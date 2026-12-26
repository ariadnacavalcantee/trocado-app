import { test } from 'node:test'; import a from 'node:assert/strict'; import fs from 'node:fs'; import { createHmac } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { atender, assinaturaValida, mensagensDe, outroFormato } from '../supabase/functions/whatsapp/bot.js';
import { vazio, TABELAS } from '../src/core.js';
const U1 = '00000000-0000-0000-0000-000000000001', U2 = '00000000-0000-0000-0000-000000000002';
test('banco: cada pessoa só vê e altera o que é dela', async () => {
  const d = new PGlite();
  await d.exec(`create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema auth, public to anon, authenticated, service_role; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$; insert into auth.users values ('${U1}'),('${U2}');`);
  await d.exec(fs.readFileSync(new URL('../supabase/migrations/0001_inicial.sql', import.meta.url), 'utf8'));
  const como = async (u, q) => { await d.exec(`set app.uid='${u}'; set role authenticated;`); try { return await d.query(q); } finally { await d.exec('reset role'); } };
  await como(U1, `insert into contas(nome,saldo_inicial) values ('Minha',100)`);
  await como(U1, `insert into movimentos(tipo,data,descricao,categoria,valor) values ('despesa','2026-12-26','Almoço','Alimentação',35)`);
  a.equal((await como(U2, 'select * from movimentos')).rows.length, 0); a.equal((await como(U1, 'select * from movimentos')).rows.length, 1);
  a.equal((await como(U2, 'delete from movimentos')).affectedRows, 0);
  await a.rejects(como(U2, `insert into contas(user_id,nome) values ('${U1}','x')`), /row-level security/);
  await a.rejects(como(U1, `insert into whatsapp_vinculos values ('5585','${U1}')`), /permission denied/);
  await a.rejects(como(U1, 'select * from whatsapp_codigos'), /permission denied/);
  await a.rejects(como(U1, `insert into movimentos(tipo,data,descricao,categoria,valor) values ('despesa','2026-12-26','x','Outros',-1)`), /check/);
  const c = (await como(U1, 'select gerar_codigo_whatsapp() c')).rows[0].c; a.match(c, /^[A-HJ-NP-Z2-9]{8}$/);
  await d.exec('set role anon'); await a.rejects(d.query('select * from movimentos'), /permission denied/); await a.rejects(d.query('select gerar_codigo_whatsapp()'), /permission denied/); await d.exec('reset role');
  const cols = (await d.query(`select table_name t, column_name c from information_schema.columns where table_schema='public'`)).rows; for (const t of TABELAS) a.ok(cols.some(x => x.t === t && x.c === 'criado_em'), t);
});
function mundo({ ia, falha9 } = {}) {
  const db = { ...vazio(), contas: [{ id: 'c1', nome: 'Conta', saldo_inicial: 1000 }] }, msgs = {}, vinc = {}, enviadas = []; let n = 0;
  const repo = { registrar: async (id, texto) => msgs[id] ? false : !!(msgs[id] = { texto }), usuario: async t => vinc[t] ?? null, vincular: async (t, c) => c === 'ABCD2345' ? (vinc[t] = 'u') : null, carregar: async () => db,
    ultimo: async () => db.movimentos.at(-1) ?? null, concluir: async (id, x) => Object.assign(msgs[id], x),
    aplicar: async (_, ops) => { let id = null; for (const o of ops) { if (o.op === 'insert') db[o.tabela].push({ ...o.dados, id: id = 'm' + ++n }); if (o.op === 'delete') db[o.tabela] = db[o.tabela].filter(x => x.id !== o.id); } return id; } };
  const buscar = async (url, o) => { const b = JSON.parse(o.body); if (url.includes('anthropic')) return ia ? new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(ia) }] })) : new Response('x', { status: 500 }); if (falha9 && b.to.length === 12) return new Response(JSON.stringify({ error: { code: 131030, message: 'not in allowed list' } }), { status: 400 }); enviadas.push(b); return new Response('{}'); };
  const manda = (t, id = 'w' + ++n, from = '558588887777') => atender({ id, from, type: 'text', text: { body: t } }, repo, { versao: 'v23.0', phoneId: '1', token: 't', anthropic: 'k', hoje: '2026-12-26' }, buscar);
  return { db, msgs, enviadas, manda };
}
test('whatsapp: vincula, lança, consulta, desfaz e não repete', async () => {
  const w = mundo(); await w.manda('gastei 35 no almoço'); a.match(w.enviadas[0].text.body, /não está conectado/); a.equal(w.db.movimentos.length, 0);
  await w.manda('vincular ERRADO99'); a.match(w.enviadas.at(-1).text.body, /inválido/); await w.manda('vincular abcd2345'); a.match(w.enviadas.at(-1).text.body, /conectado ao Trocado/);
  await w.manda('gastei 35 reais no almoço', 'fixo'); await w.manda('gastei 35 reais no almoço', 'fixo'); a.equal(w.db.movimentos.length, 1); a.match(w.enviadas.at(-1).text.body, /Despesa registrada/);
  await w.manda('Qual meu saldo atual?'); a.match(w.enviadas.at(-1).text.body, /R\$ 965,00/); await w.manda('desfazer'); a.equal(w.db.movimentos.length, 0);
});
test('whatsapp: IA ajuda quando a regra não entende, e a falha da IA não trava', async () => {
  let w = mundo({ ia: { frase: 'gastei 35 com almoço', categoria: 'Alimentação' } }); await w.manda('vincular ABCD2345'); await w.manda('foram trinta e cinco conto no rango'); a.equal(w.db.movimentos[0].valor, 35);
  w = mundo(); await w.manda('vincular ABCD2345'); await w.manda('blá blá'); a.match(w.enviadas.at(-1).text.body, /Não entendi/);
});
test('whatsapp: nono dígito', async () => { a.equal(outroFormato('558588887777'), '5585988887777'); a.equal(outroFormato('5585988887777'), '558588887777'); const w = mundo({ falha9: true }); await w.manda('oi'); a.equal(w.enviadas[0].to, '5585988887777'); });
test('assinatura da Meta', async () => { const b = '{"a":"ç"}', s = 'sha256=' + createHmac('sha256', 'seg').update(b).digest('hex'); a.ok(await assinaturaValida(b, s, 'seg')); a.ok(!await assinaturaValida(b + ' ', s, 'seg')); a.ok(!await assinaturaValida(b, null, 'seg')); a.ok(!await assinaturaValida(b, s, '')); a.equal(mensagensDe({ entry: [{ changes: [{ value: { statuses: [{}] } }] }] }).length, 0); });

// Onde os dados ficam: no banco (com login) quando configurado, senão só neste navegador.
import { vazio, TABELAS, somaMes, mesDe, diaNoMes, somaDias } from './core.js';
const URL_SB = import.meta.env.VITE_SUPABASE_URL, CHAVE = import.meta.env.VITE_SUPABASE_KEY;
export const online = !!(URL_SB && CHAVE);
let sb;
export async function cliente() { if (online && !sb) { const { createClient } = await import('@supabase/supabase-js'); sb = createClient(URL_SB, CHAVE); } return sb; }
const ok = r => { if (r.error) throw new Error(r.error.message); return r.data; };
const NOME = 'trocado:v1';
export const novoId = () => crypto.randomUUID?.() ?? 'id' + Date.now() + Math.random().toString(16).slice(2);

const DEMO = 'trocado:exemplo';
const lerLocal = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const gravarLocal = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const modo = online ? 'servidor' : window.claude?.use ? 'conta' : 'navegador';
let pasta = null; // coleção privada da pessoa, quando o app roda dentro do Claude
export const lerDemo = () => lerLocal(DEMO);
export const guardarDemo = db => gravarLocal(DEMO, db);
const espera = ms => new Promise(r => setTimeout(r, ms));
async function insiste(f) { for (let n = 0; ; n++) try { return await f(); } catch (e) { if (n < 5 && ['unavailable', 'resource_exhausted'].includes(e?.code)) await espera(600 * 2 ** n * (1 + Math.random() / 2)); else throw new Error(e?.code === 'quota_exceeded' ? 'O espaço deste app acabou. Baixe um backup em Ajustes.' : 'Não deu para salvar. Confira a conexão e tente de novo.'); } }
const porOrdem = (a, b) => (a.criado_em || '') < (b.criado_em || '') ? -1 : (a.criado_em || '') > (b.criado_em || '') ? 1 : 0;

// Chama aoMudar com os dados na abertura e sempre que mudarem em outro aparelho. Devolve null quando ainda não há nada salvo.
export async function abrir(aoMudar, aoFalhar) {
  if (modo === 'navegador') { const l = lerLocal(NOME); return aoMudar(l && { ...vazio(), ...l }); }
  if (modo === 'servidor') { const lê = () => carregarServidor().then(aoMudar).catch(e => aoFalhar(e.message)); addEventListener('focus', lê); return lê(); }
  const [banco, usuario] = await Promise.all([window.claude.use('db'), window.claude.use('user')]), id = usuario && await usuario.id();
  if (!banco || !id) return aoFalhar('Abra este app com a sua conta do Claude para ver e salvar seus dados.');
  pasta = t => banco.collection(`data/users/${id}/lists/${t}`);
  const db = vazio(), prontas = new Set(), aviso = setTimeout(() => aoFalhar('A conexão está demorando. Seus dados aparecem assim que ela voltar.', true), 10000);
  for (const t of TABELAS) pasta(t).onSnapshot(s => { if (s.metadata.fromCache && !prontas.has(t)) return; db[t] = s.docs.map(d => ({ ...d.data(), id: d.id })).sort(porOrdem); prontas.add(t); if (prontas.size === TABELAS.length) { clearTimeout(aviso); aoMudar(TABELAS.some(t => db[t].length) ? { ...db } : null); } }, () => { clearTimeout(aviso); aoFalhar('A conexão com seus dados caiu. Recarregue a página.'); });
}
async function carregarServidor() {
  const c = await cliente(), db = vazio();
  await Promise.all(TABELAS.map(async t => { for (let i = 0; ; i += 1000) { const l = ok(await c.from(t).select('*').order('criado_em').order('id').range(i, i + 999)); db[t].push(...l); if (l.length < 1000) break; } }));
  return TABELAS.some(t => db[t].length) ? db : null;
}
// O que ficou salvo só neste navegador, de antes do login.
export const deAntes = () => { const l = modo === 'servidor' && lerLocal(NOME); return l && l.movimentos?.length ? { ...vazio(), ...l } : null; };
export const esquecerAntes = () => gravarLocal(NOME, null);
export async function aplicar(db, ops, demo) {
  const n = { ...db };
  for (const o of ops) {
    let linha = o.op === 'insert' ? { id: novoId(), criado_em: new Date().toISOString(), ...o.dados } : o.op === 'update' ? { ...n[o.tabela].find(x => x.id === o.id), ...o.dados } : null;
    if (!demo && modo === 'servidor') {
      const c = await cliente();
      if (o.op === 'insert') linha = ok(await c.from(o.tabela).insert(linha).select().single());
      else if (o.op === 'update') ok(await c.from(o.tabela).update(o.dados).eq('id', o.id));
      else ok(await c.from(o.tabela).delete().eq('id', o.id));
    } else if (!demo && modo === 'conta') { const d = pasta(o.tabela).doc(o.id ?? linha.id); await insiste(() => o.op === 'delete' ? d.delete() : d.set(linha)); }
    n[o.tabela] = o.op === 'insert' ? [...n[o.tabela], linha] : o.op === 'update' ? n[o.tabela].map(x => x.id === o.id ? linha : x) : n[o.tabela].filter(x => x.id !== o.id);
  }
  if (demo) guardarDemo(n);
  else if (modo === 'navegador' && !gravarLocal(NOME, n)) throw new Error('Este navegador bloqueou o armazenamento. Baixe um backup em Ajustes para não perder os dados.');
  return n;
}
// Troca tudo pelo conteúdo de um backup.
export async function substituir(antes, n) {
  if (modo === 'servidor') {
    // ids novos para tudo, mantendo as ligações; grava primeiro o novo e só depois apaga o antigo
    const c = await cliente(), ids = {}, novo = id => id ? ids[id] ??= crypto.randomUUID() : null, usados = new Set(), CAMPOS = { contas: ['nome', 'saldo_inicial'], cartoes: ['nome', 'limite', 'dia_fechamento', 'dia_vencimento'], movimentos: ['tipo', 'data', 'vencimento', 'descricao', 'contraparte', 'categoria', 'subcategoria', 'valor', 'forma', 'parcelas', 'status', 'repete', 'dia_repeticao', 'observacoes', 'origem'], pagamentos: ['mes', 'valor', 'data'], orcamentos: ['categoria', 'limite'], dividas: ['credor', 'descricao', 'valor_parcela', 'total_parcelas', 'parcelas_pagas', 'juros_mes', 'dia_vencimento'], investimentos: ['nome', 'faixa', 'instituicao', 'aplicado', 'atual', 'vencimento'], metas: ['faixa', 'percentual'], regras: ['palavra', 'categoria', 'subcategoria'] };
    const existe = (t, id) => n[t].some(x => x.id === id);
    for (const t of ['orcamentos', 'metas', 'regras']) if (antes[t].length) ok(await c.from(t).delete().in('id', antes[t].map(x => x.id)));
    for (const t of TABELAS) {
      const l = n[t].filter(x => !x.exemplo && (t !== 'pagamentos' || existe('cartoes', x.cartao_id))).map(x => { const o = { id: novo(x.id) }; for (const k of CAMPOS[t]) if (x[k] !== undefined && x[k] !== null) o[k] = x[k]; if (x.criado_em) o.criado_em = x.criado_em; if (t === 'movimentos' || t === 'pagamentos') { o.conta_id = existe('contas', x.conta_id) ? novo(x.conta_id) : null; o.cartao_id = existe('cartoes', x.cartao_id) ? novo(x.cartao_id) : null; } usados.add(o.id); return o; });
      const grupos = {}; for (const x of l) (grupos[Object.keys(x).sort()] ??= []).push(x); // o banco exige as mesmas colunas em cada envio
      for (const g of Object.values(grupos)) for (let i = 0; i < g.length; i += 200) ok(await c.from(t).insert(g.slice(i, i + 200)));
    }
    for (const t of ['pagamentos', 'movimentos', 'cartoes', 'contas', 'dividas', 'investimentos']) for (let i = 0; i < antes[t].length; i += 100) ok(await c.from(t).delete().in('id', antes[t].slice(i, i + 100).map(x => x.id)));
    return (await carregarServidor()) ?? vazio();
  }
  if (modo === 'conta') {
    const f = []; for (const t of TABELAS) { const ids = new Set(n[t].map(x => x.id)); for (const x of n[t]) f.push(() => pasta(t).doc(x.id).set(x)); for (const x of antes[t]) if (!ids.has(x.id)) f.push(() => pasta(t).doc(x.id).delete()); }
    await Promise.all([0, 1, 2, 3].map(async () => { for (let g; (g = f.shift());) await insiste(g); }));
  } else if (!gravarLocal(NOME, n)) throw new Error('Este navegador bloqueou o armazenamento.');
  return n;
}
export async function baixar(nome, texto) {
  if (modo === 'conta') { const d = await window.claude.use('downloads'); if (!d) throw new Error('Este aparelho não permite baixar arquivos por aqui.'); try { await d.save({ filename: nome, data: texto }); } catch (e) { if (e.code !== 'declined') throw new Error('Não deu para baixar. Tente abrir no computador.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto])); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Dados fictícios, com datas em volta de hoje, para conhecer o app.
export function exemplos(hoje) {
  const db = vazio(), m0 = mesDe(hoje), e = { exemplo: true };
  db.contas = [{ id: 'ex-c1', nome: 'Conta principal', saldo_inicial: 2400, ...e }, { id: 'ex-c2', nome: 'Carteira', saldo_inicial: 400, ...e }];
  db.cartoes = [{ id: 'ex-k1', nome: 'Cartão principal', limite: 4500, dia_fechamento: 3, dia_vencimento: 10, ...e }, { id: 'ex-k2', nome: 'Cartão reserva', limite: 1500, dia_fechamento: 20, dia_vencimento: 27, ...e }];
  let n = 0;
  const mov = (k, dia, tipo, descricao, categoria, subcategoria, valor, x = {}) => { const data = diaNoMes(somaMes(m0, k), dia); if (data > hoje && x.status !== 'pendente') return; db.movimentos.push({ id: 'ex-m' + ++n, tipo, data, vencimento: null, descricao, contraparte: '', categoria, subcategoria, valor, forma: x.cartao_id ? 'Crédito' : 'Pix', conta_id: x.cartao_id ? null : 'ex-c1', cartao_id: null, parcelas: 1, status: 'pago', repete: 'nenhuma', dia_repeticao: null, observacoes: '', origem: 'app', ...e, ...x }); };
  const v = [0, 38, -22, 51, 17, -30, 44];
  for (let k = -6; k <= 0; k++) {
    const d = v[k + 6];
    mov(k, 5, 'receita', 'Salário', 'Salário', '', 4200); if (k % 2 === 0) mov(k, 18, 'receita', 'Projeto de site', 'Serviços', '', 1150 + d * 6);
    mov(k, 6, 'despesa', 'Aluguel', 'Moradia', 'Aluguel', 1350); mov(k, 8, 'despesa', 'Internet', 'Moradia', 'Contas', 99.9); mov(k, 12, 'despesa', 'Luz', 'Moradia', 'Contas', 148 + d);
    mov(k, 4, 'despesa', 'Supermercado', 'Alimentação', 'Mercado', 412.35 + d); mov(k, 17, 'despesa', 'Supermercado', 'Alimentação', 'Mercado', 286.7 - d); mov(k, 14, 'despesa', 'Almoço', 'Alimentação', 'Restaurante', 38.5, { conta_id: 'ex-c2', forma: 'Dinheiro' });
    mov(k, 9, 'despesa', 'Gasolina', 'Transporte', 'Combustível', 180 + d); mov(k, 21, 'despesa', 'Uber', 'Transporte', 'Aplicativo', 27.4, { cartao_id: 'ex-k1' }); mov(k, 15, 'despesa', 'Streaming', 'Assinaturas', 'Streaming', 44.9, { cartao_id: 'ex-k1' });
    mov(k, 22, 'despesa', 'Jantar', 'Alimentação', 'Restaurante', 96 + d, { cartao_id: 'ex-k2' }); mov(k, 7, 'despesa', 'Aporte', 'Investimentos', 'Aportes', 400); mov(k, 23, 'despesa', 'Cinema', 'Lazer', 'Saídas', 62);
  }
  mov(-2, 11, 'despesa', 'Notebook', 'Compras', 'Eletrônicos', 3200, { cartao_id: 'ex-k1', parcelas: 10 }); mov(-1, 19, 'despesa', 'Tênis', 'Compras', 'Roupas', 360, { cartao_id: 'ex-k2', parcelas: 3 }); mov(-3, 13, 'despesa', 'Consulta', 'Saúde', 'Consultas', 220);
  const fut = (dias, tipo, descricao, contraparte, categoria, valor, repete = 'nenhuma') => { const data = somaDias(hoje, dias); db.movimentos.push({ id: 'ex-m' + ++n, tipo, data, vencimento: data, descricao, contraparte, categoria, subcategoria: '', valor, forma: '', conta_id: 'ex-c1', cartao_id: null, parcelas: 1, status: 'pendente', repete, dia_repeticao: repete === 'mensal' ? +data.slice(8) : null, observacoes: '', origem: 'app', ...e }); };
  fut(-2, 'despesa', 'Água', 'Companhia de água', 'Moradia', 74.2, 'mensal'); fut(4, 'despesa', 'Plano de saúde', 'Operadora', 'Saúde', 289, 'mensal'); fut(9, 'receita', 'Identidade visual', 'Cliente Aurora', 'Serviços', 900); fut(16, 'despesa', 'Seguro do carro', 'Seguradora', 'Transporte', 168.4, 'mensal');
  // faturas já vencidas entram como pagas
  import_faturas(db, hoje, e);
  db.orcamentos = [['Alimentação', 800], ['Moradia', 1700], ['Transporte', 300], ['Lazer', 200], ['Compras', 400], ['Assinaturas', 60]].map(([categoria, limite], i) => ({ id: 'ex-o' + i, categoria, limite, ...e }));
  db.dividas = [{ id: 'ex-d1', credor: 'Banco', descricao: 'Empréstimo pessoal', valor_parcela: 210, total_parcelas: 18, parcelas_pagas: 7, juros_mes: 1.9, dia_vencimento: 15, ...e }];
  db.investimentos = [['Tesouro Selic', 'rf_diaria', 'Corretora', 3000, 3184.6], ['CDB 1 ano', 'rf_curto', 'Banco', 1500, 1571.2], ['LCI', 'rf_medio', 'Banco', 1200, 1246.9], ['Tesouro IPCA+', 'rf_longo', 'Corretora', 900, 921.4], ['Fundo imobiliário', 'fiis', 'Corretora', 350, 361.1], ['ETF de índice', 'etfs', 'Corretora', 300, 322.5], ['Ações', 'acoes', 'Corretora', 200, 187.3]].map(([nome, faixa, instituicao, aplicado, atual], i) => ({ id: 'ex-i' + i, nome, faixa, instituicao, aplicado, atual, vencimento: null, ...e }));
  return db;
}
import { faturas } from './core.js';
function import_faturas(db, hoje, e) { let i = 0; for (const f of faturas(db)) for (const x of f.faturas) if (x.vencimento < hoje) db.pagamentos.push({ id: 'ex-p' + i++, cartao_id: f.cartao.id, mes: x.mes + '-01', valor: x.total, data: x.vencimento, conta_id: 'ex-c1', ...e }); }
// Fica só o que a pessoa lançou por cima dos exemplos.
export function semExemplos(db) {
  const n = Object.fromEntries(TABELAS.map(t => [t, db[t].filter(x => !x.exemplo)])), tem = (t, id) => n[t].some(x => x.id === id);
  if (!n.contas.length) n.contas = [{ id: novoId(), nome: 'Conta principal', saldo_inicial: 0 }];
  n.movimentos = n.movimentos.map(m => ({ ...m, conta_id: tem('contas', m.conta_id) || m.cartao_id ? m.conta_id : n.contas[0].id, ...(m.cartao_id && !tem('cartoes', m.cartao_id) ? { cartao_id: null, conta_id: n.contas[0].id, parcelas: 1, forma: '' } : {}) }));
  n.pagamentos = n.pagamentos.filter(p => tem('cartoes', p.cartao_id));
  return n;
}

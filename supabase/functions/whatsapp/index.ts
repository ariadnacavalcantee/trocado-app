import { createClient } from 'npm:@supabase/supabase-js@2';
import { TABELAS, vazio } from './core.js';
import { assinaturaValida, atender, mensagensDe } from './bot.js';

const env = (k: string) => Deno.env.get(k) ?? '';
const cfg = { token: env('WHATSAPP_TOKEN'), phoneId: env('WHATSAPP_PHONE_NUMBER_ID'), segredo: env('WHATSAPP_APP_SECRET'), verificacao: env('WHATSAPP_VERIFY_TOKEN'), versao: env('WHATSAPP_API_VERSAO') || 'v23.0', anthropic: env('ANTHROPIC_API_KEY') };
const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const ok = <T>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };

const repo = {
  async registrar(id: string, texto: string) { const { error } = await sb.from('whatsapp_mensagens').insert({ id, texto }); if (error && error.code !== '23505') throw new Error(error.message); return !error; },
  async usuario(telefone: string) { return ok(await sb.from('whatsapp_vinculos').select('user_id').eq('telefone', telefone).maybeSingle())?.user_id ?? null; },
  async vincular(telefone: string, codigo: string) {
    const c = ok(await sb.from('whatsapp_codigos').delete().eq('codigo', codigo).gt('expira_em', new Date().toISOString()).select('user_id').maybeSingle());
    if (!c) return null;
    ok(await sb.from('whatsapp_vinculos').upsert({ telefone, user_id: c.user_id }));
    return c.user_id;
  },
  async carregar(userId: string) {
    const db: Record<string, unknown[]> = vazio();
    await Promise.all(TABELAS.map(async (t: string) => { for (let i = 0; ; i += 1000) { const l = ok(await sb.from(t).select('*').eq('user_id', userId).order('criado_em').order('id').range(i, i + 999)) as unknown[]; db[t].push(...l); if (l.length < 1000) break; } }));
    return db;
  },
  async ultimo(userId: string) {
    const m = ok(await sb.from('whatsapp_mensagens').select('movimento_id').eq('user_id', userId).not('movimento_id', 'is', null).order('criado_em', { ascending: false }).limit(1).maybeSingle());
    return m ? ok(await sb.from('movimentos').select('*').eq('id', m.movimento_id).maybeSingle()) : null;
  },
  async aplicar(userId: string, ops: any[]) {
    let id = null;
    for (const o of ops) {
      if (o.op === 'insert') { const d = ok(await sb.from(o.tabela).insert({ ...o.dados, user_id: userId, ...(o.tabela === 'movimentos' ? { origem: 'whatsapp' } : {}) }).select('id').single()) as { id: string }; if (o.tabela === 'movimentos' && ops.length === 1) id = d.id; }
      else if (o.op === 'update') ok(await sb.from(o.tabela).update(o.dados).eq('id', o.id).eq('user_id', userId));
      else ok(await sb.from(o.tabela).delete().eq('id', o.id).eq('user_id', userId));
    }
    return id;
  },
  async concluir(id: string, dados: Record<string, unknown>) { await sb.from('whatsapp_mensagens').update(dados).eq('id', id); },
};

Deno.serve(async req => {
  const url = new URL(req.url), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method === 'GET') {
    if (url.searchParams.has('status')) return Response.json({ whatsapp: !!(cfg.token && cfg.phoneId && cfg.segredo && cfg.verificacao), ia: !!cfg.anthropic }, { headers: cors });
    const v = url.searchParams;
    return v.get('hub.mode') === 'subscribe' && cfg.verificacao && v.get('hub.verify_token') === cfg.verificacao ? new Response(v.get('hub.challenge')) : new Response('Não autorizado', { status: 403 });
  }
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  const corpo = await req.text();
  if (!(await assinaturaValida(corpo, req.headers.get('x-hub-signature-256'), cfg.segredo))) return new Response('Assinatura inválida', { status: 401 });
  const tarefa = (async () => { for (const m of mensagensDe(JSON.parse(corpo))) await atender(m, repo, cfg); })().catch(e => console.error(e));
  // @ts-ignore: responde à Meta na hora e termina o trabalho em seguida
  EdgeRuntime.waitUntil(tarefa);
  return new Response('ok');
});

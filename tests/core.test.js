import { test } from 'node:test'; import a from 'node:assert/strict';
import * as c from '../src/core.js';
const H = '2026-12-26';
const base = () => ({ ...c.vazio(), contas: [{ id: 'c1', nome: 'Conta principal', saldo_inicial: 1000 }, { id: 'c2', nome: 'Carteira', saldo_inicial: 50 }], cartoes: [{ id: 'k1', nome: 'Nubank', limite: 3000, dia_fechamento: 3, dia_vencimento: 10 }, { id: 'k2', nome: 'Inter', limite: 1000, dia_fechamento: 25, dia_vencimento: 5 }] });
const L = (t, db = base()) => c.interpretar(t, db, H);
const casos = [
  ['gastei 35 reais no almoço', 'despesa', 35, 'Almoço', 'Alimentação', H],
  ['paguei 120 reais de combustível', 'despesa', 120, 'Combustível', 'Transporte', H],
  ['recebi 2.500 reais de salário', 'receita', 2500, 'Salário', 'Salário', H],
  ['paguei 89,90 de internet', 'despesa', 89.9, 'Internet', 'Moradia', H],
  ['Gastei R$ 1.234,56 com mercado ontem', 'despesa', 1234.56, 'Mercado', 'Alimentação', '2026-12-25'],
  ['recebi 2,5 mil de freela', 'receita', 2500, 'Freela', 'Renda extra', H],
  ['gastei 18 no uber dia 20', 'despesa', 18, 'Uber', 'Transporte', '2026-12-20'],
  ['gastei 18 no uber dia 28', 'despesa', 18, 'Uber', 'Transporte', '2026-11-28'],
  ['paguei 60 de remédio em 12/12', 'despesa', 60, 'Remédio', 'Saúde', '2026-12-12'],
  ['almoço 32', 'despesa', 32, 'Almoço', 'Alimentação', H],
  ['netflix 44,90', 'despesa', 44.9, 'Netflix', 'Assinaturas', H],
  ['vendi um notebook por 1500', 'receita', 1500, 'Notebook', 'Vendas', H],
  ['investi 300 em FIIs', 'despesa', 300, 'FIIs', 'Investimentos', H],
  ['gastei 40 no pix com lanche', 'despesa', 40, 'Lanche', 'Alimentação', H],
  ['gastei 10 reais e 50 centavos no café', 'despesa', 10.5, 'Café', 'Alimentação', H],
  ['gastei 25 na segunda com cinema', 'despesa', 25, 'Cinema', 'Lazer', '2026-12-21'],
  ['paguei 200 pra Maria', 'despesa', 200, 'Maria', 'Outros', H],
  ['gastei 2500 com aluguel', 'despesa', 2500, 'Aluguel', 'Moradia', H],
];
for (const [t, tipo, v, d, cat, data] of casos) test('lê: ' + t, () => { const r = L(t); a.equal(r.acao, 'lancar'); a.deepEqual([r.mov.tipo, r.mov.valor, r.mov.descricao, r.mov.categoria, r.mov.data, r.mov.status], [tipo, v, d, cat, data, 'pago']); });
test('cartão e parcelas', () => {
  let r = L('comprei tênis de 300 em 3x no nubank'); a.deepEqual([r.mov.valor, r.mov.parcelas, r.mov.cartao_id, r.mov.descricao, r.mov.categoria], [300, 3, 'k1', 'Tênis', 'Compras']);
  r = L('comprei um fone em 10x de 50 no nubank'); a.deepEqual([r.mov.valor, r.mov.parcelas, r.mov.descricao], [500, 10, 'Fone']);
  a.equal(L('gastei 50 no crédito').motivo, 'cartao');
});
test('contas futuras', () => {
  let r = L('tenho que pagar 120 de luz dia 10'); a.deepEqual([r.mov.status, r.mov.data, r.mov.tipo, r.mov.descricao], ['pendente', '2027-01-10', 'despesa', 'Luz']);
  r = L('vou receber 800 do cliente dia 30'); a.deepEqual([r.mov.status, r.mov.data, r.mov.tipo, r.mov.categoria], ['pendente', '2026-12-30', 'receita', 'Serviços']);
});
test('não lança o que não deve', () => { for (const t of ['não paguei 50 de luz', 'kkkk', 'gastei no almoço', '35', 'me conta uma piada', 'gastei 0 no almoço']) a.equal(L(t).acao, 'desconhecido', t); });
test('consultas do briefing', () => {
  const e = { 'Quanto gastei este mês?': 'gastos', 'Qual meu saldo atual?': 'saldo', 'Quais contas vencem esta semana?': 'vencimentos', 'Quanto gastei com alimentação?': 'gastos', 'Quanto tenho disponível?': 'saldo', 'Faça um resumo financeiro do mês.': 'resumo', 'quanto recebi em novembro?': 'receitas' };
  for (const [t, tipo] of Object.entries(e)) { const r = L(t); a.equal(r.acao, 'consulta', t); a.equal(r.tipo, tipo, t); }
  a.equal(L('Quanto gastei com alimentação?').categoria, 'Alimentação'); a.equal(L('quanto gastei com uber este mês?').termo, 'uber'); a.equal(L('Quanto gastei este mês?').termo, null); a.equal(L('quanto recebi em novembro?').periodo.mes, '2026-11');
});
test('confirmação no formato pedido', () => { const r = c.processar('gastei 35 reais no almoço', base(), H); a.ok(r.resposta.startsWith('✅ Despesa registrada com sucesso!\n\nDescrição: Almoço\nValor: R$ 35,00\nCategoria: Alimentação\nData: 26/12/2026\n\nSeu saldo foi atualizado')); a.match(r.resposta, /R\$ 1\.015,00/); });
test('fatura: fechamento, virada de ano e parcelas somam o total', () => {
  const [n, i] = base().cartoes;
  a.equal(c.mesFatura(n, '2026-12-02'), '2026-12'); a.equal(c.mesFatura(n, '2026-12-03'), '2027-01'); a.equal(c.mesFatura(i, '2026-12-24'), '2027-01'); a.equal(c.mesFatura(i, '2026-12-25'), '2027-02');
  const p = c.parcelasDe({ cartao_id: 'k1', data: H, valor: 100, parcelas: 3 }, base()); a.deepEqual(p.map(x => x.valor), [33.34, 33.33, 33.33]); a.deepEqual(p.map(x => x.mes), ['2027-01', '2027-02', '2027-03']);
});
test('cartão não mexe no saldo até pagar a fatura', () => {
  const db = base(); let r = c.processar('gastei 200 no nubank com mercado', db, H); db.movimentos.push({ id: 'm', ...r.ops[0].dados });
  a.equal(c.saldos(db).total, 1050); a.equal(c.faturas(db)[0].disponivel, 2800);
  r = c.processar('paguei fatura do nubank 200', db, H); a.equal(r.ops[0].tabela, 'pagamentos'); db.pagamentos.push({ id: 'p', ...r.ops[0].dados });
  a.equal(c.saldos(db).total, 850); a.equal(c.faturas(db)[0].disponivel, 3000); a.equal(c.resumoMes(db, '2027-01').despesas, 200);
  a.match(c.processar('paguei fatura do nubank 200', db, H).resposta, /não tem fatura/);
});
test('pagar conta pendente dá baixa sem duplicar e cria a do mês seguinte', () => {
  const db = base(); db.movimentos.push({ id: 'x', tipo: 'despesa', descricao: 'Internet', contraparte: '', categoria: 'Moradia', valor: 89.9, data: '2026-12-31', vencimento: '2026-12-31', status: 'pendente', repete: 'mensal', dia_repeticao: 31, parcelas: 1 });
  const r = c.processar('paguei 89,90 de internet', db, H); a.equal(r.ops[0].op, 'update'); a.equal(r.ops[0].id, 'x'); a.equal(r.ops[1].dados.data, '2027-01-31'); a.equal(r.ops[1].dados.status, 'pendente'); a.match(r.resposta, /marcada como paga/);
});
test('orçamento avisa', () => { const db = base(); db.orcamentos.push({ id: 'o', categoria: 'Alimentação', limite: 30 }); a.match(c.processar('gastei 35 no almoço', db, H).resposta, /passou do limite em R\$ 5,00/); });
test('desfazer', () => { a.equal(c.processar('desfazer', base(), H, { id: 'z', descricao: 'Almoço', valor: 35 }).ops[0].op, 'delete'); a.equal(c.processar('desfazer', base(), H).ops.length, 0); });
test('regra ensinada vence o dicionário', () => { const db = base(); db.regras.push({ palavra: 'maria', categoria: 'Moradia', subcategoria: 'Casa' }); a.equal(L('paguei 200 pra Maria', db).mov.categoria, 'Moradia'); });
test('recorrentes e previsão', () => {
  const db = base(); for (const m of ['09', '10', '11']) { db.movimentos.push({ id: 'n' + m, tipo: 'despesa', descricao: 'Netflix', categoria: 'Assinaturas', valor: 40, data: `2026-${m}-05`, status: 'pago', parcelas: 1 }, { id: 'v' + m, tipo: 'despesa', descricao: 'Coisa ' + m, categoria: 'Outros', valor: 60, data: `2026-${m}-08`, status: 'pago', parcelas: 1 }, { id: 's' + m, tipo: 'receita', descricao: 'Salário', categoria: 'Salário', valor: 1000, data: `2026-${m}-01`, status: 'pago', parcelas: 1 }); }
  a.equal(c.recorrentes(db, H).length, 1); const p = c.previsao(db, H, 2); a.deepEqual([p.meses[0].recorrentes, p.meses[0].variavel, p.meses[0].receitas, p.meses[0].despesas], [40, 60, 1000, 100]); a.equal(p.meses[1].saldo, c.cent(p.inicio + 1800));
});
test('carteira: renda variável acima da meta', () => { const db = base(); db.investimentos = [{ faixa: 'rf_diaria', aplicado: 700, atual: 750 }, { faixa: 'acoes', aplicado: 250, atual: 250 }]; db.metas = [{ faixa: 'acoes', percentual: 10 }, { faixa: 'fiis', percentual: 10 }]; const k = c.carteira(db); a.equal(k.variavel.parte, .25); a.ok(k.acima); a.equal(k.rendimento, 50); a.ok(c.alertas(db, H).some(x => /Renda variável/.test(x.texto))); });

// Regras financeiras e interpretação de mensagens.
// Usado pelo app e pela função do WhatsApp: os dois calculam sempre igual.

export const CATEGORIAS = ['Alimentação','Moradia','Transporte','Saúde','Educação','Lazer','Compras','Assinaturas','Impostos','Investimentos','Outros'];
export const CATEGORIAS_RECEITA = ['Salário','Renda extra','Vendas','Serviços','Comissões','Outras entradas'];
export const FORMAS = ['Pix','Débito','Crédito','Dinheiro','Boleto','Transferência'];
export const TABELAS = ['contas','cartoes','movimentos','pagamentos','orcamentos','dividas','investimentos','metas','regras'];
export const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
export const vazio = () => Object.fromEntries(TABELAS.map(t => [t, []]));

// ---------- texto, datas e dinheiro ----------
export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const brl = v => (v < 0 ? '-' : '') + 'R$ ' + Math.abs(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const cent = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const soma = (l, f = x => x) => cent(l.reduce((a, x) => a + Number(f(x) || 0), 0));
const p2 = n => String(n).padStart(2, '0');
export const hojeEm = (tz = 'America/Fortaleza') => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
export const mesDe = d => d.slice(0, 7);
export const somaMes = (mes, n) => { const [a, m] = mes.split('-').map(Number); const t = a * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${p2(t % 12 + 1)}`; };
export const ultimoDia = mes => { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate(); };
export const diaNoMes = (mes, dia) => `${mes}-${p2(Math.min(dia, ultimoDia(mes)))}`;
export const somaDias = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const difDias = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5);
export const dataBR = d => d.split('-').reverse().join('/');
export const nomeMes = mes => `${MESES[+mes.slice(5) - 1]} de ${mes.slice(0, 4)}`;
export const lerValor = s => { const t = String(s ?? '').replace(/[^\d.,-]/g, ''); return t ? cent(numero(t.replace(/^(\d{1,3}(?:\.\d{3})*)\.(\d{2})$/, '$1,$2'))) || 0 : 0; };
const maiuscula = s => s ? s[0].toUpperCase() + s.slice(1) : s;

// ---------- cartões e parcelas ----------
// Compra no dia do fechamento ou depois entra na fatura seguinte. A fatura leva o mês do vencimento.
export function mesFatura(cartao, data) {
  const dia = +data.slice(8), fech = Math.min(cartao.dia_fechamento, ultimoDia(mesDe(data)));
  const mesFechamento = somaMes(mesDe(data), dia >= fech ? 1 : 0);
  return somaMes(mesFechamento, cartao.dia_vencimento <= cartao.dia_fechamento ? 1 : 0);
}
export function parcelasDe(m, db) {
  const cartao = m.cartao_id && db.cartoes.find(c => c.id === m.cartao_id);
  if (!cartao) return [{ mes: mesDe(m.data), valor: Number(m.valor), n: 1, de: 1 }];
  const de = Math.max(1, m.parcelas || 1), total = Math.round(m.valor * 100), base = Math.floor(total / de), ini = mesFatura(cartao, m.data);
  return Array.from({ length: de }, (_, i) => ({ mes: somaMes(ini, i), valor: (base + (i === 0 ? total - base * de : 0)) / 100, n: i + 1, de }));
}
export function faturas(db) {
  return db.cartoes.map(c => {
    const meses = {};
    for (const m of db.movimentos) if (m.cartao_id === c.id) for (const p of parcelasDe(m, db)) {
      const f = meses[p.mes] ??= { mes: p.mes, total: 0, pago: 0, itens: [] };
      f.total = cent(f.total + p.valor); f.itens.push({ ...p, mov: m });
    }
    for (const p of db.pagamentos) if (p.cartao_id === c.id) { const f = meses[mesDe(p.mes)] ??= { mes: mesDe(p.mes), total: 0, pago: 0, itens: [] }; f.pago = cent(f.pago + Number(p.valor)); }
    const lista = Object.values(meses).sort((a, b) => a.mes < b.mes ? -1 : 1).map(f => ({ ...f, aberto: Math.max(0, cent(f.total - f.pago)), vencimento: diaNoMes(f.mes, c.dia_vencimento),
      fechamento: diaNoMes(somaMes(f.mes, c.dia_vencimento <= c.dia_fechamento ? -1 : 0), c.dia_fechamento) }));
    const usado = soma(lista, f => f.aberto);
    return { cartao: c, faturas: lista, usado, disponivel: cent(c.limite - usado), gasto: soma(db.movimentos.filter(m => m.cartao_id === c.id), m => m.valor) };
  });
}

// ---------- totais ----------
const realizado = m => m.status === 'pago' || !!m.cartao_id;
export function itensDoMes(db, mes, tipo) {
  const r = [];
  for (const m of db.movimentos) if (m.tipo === tipo && realizado(m)) for (const p of parcelasDe(m, db)) if (p.mes === mes) r.push({ ...p, mov: m });
  return r;
}
const agrupa = (itens) => { const g = {}; for (const i of itens) g[i.mov.categoria] = cent((g[i.mov.categoria] || 0) + i.valor); return Object.entries(g).map(([categoria, valor]) => ({ categoria, valor })).sort((a, b) => b.valor - a.valor); };
export function resumoMes(db, mes) {
  const d = itensDoMes(db, mes, 'despesa'), r = itensDoMes(db, mes, 'receita');
  const receitas = soma(r, i => i.valor), despesas = soma(d, i => i.valor), investido = soma(d.filter(i => i.mov.categoria === 'Investimentos'), i => i.valor);
  return { mes, receitas, despesas, saldo: cent(receitas - despesas), investido, economia: receitas > 0 ? (receitas - despesas + investido) / receitas : null, porCategoria: agrupa(d), receitasPorCategoria: agrupa(r) };
}
export function saldos(db, ate = '9999-12-31') {
  const mov = (id) => soma(db.movimentos.filter(m => m.status === 'pago' && !m.cartao_id && m.data <= ate && (id === undefined || (m.conta_id || null) === id)), m => m.tipo === 'receita' ? m.valor : -m.valor);
  const fat = (id) => soma(db.pagamentos.filter(p => p.data <= ate && (id === undefined || (p.conta_id || null) === id)), p => p.valor);
  const contas = db.contas.map(c => ({ ...c, saldo: cent(Number(c.saldo_inicial) + mov(c.id) - fat(c.id)) }));
  const semConta = cent(mov(null) - fat(null));
  return { total: cent(soma(db.contas, c => c.saldo_inicial) + mov() - fat()), contas, semConta };
}
export const serie = (db, mesFim, n) => Array.from({ length: n }, (_, i) => { const mes = somaMes(mesFim, i - n + 1); return { ...resumoMes(db, mes), saldoFinal: saldos(db, `${mes}-31`).total }; });

// ---------- contas a pagar e a receber ----------
export function situacao(data, hoje, aviso = 7) {
  const dias = difDias(data, hoje);
  if (dias < 0) return { chave: 'atrasada', dias, texto: `Atrasada há ${-dias} ${dias === -1 ? 'dia' : 'dias'}` };
  if (dias === 0) return { chave: 'proxima', dias, texto: 'Vence hoje' };
  if (dias === 1) return { chave: 'proxima', dias, texto: 'Vence amanhã' };
  return { chave: dias <= aviso ? 'proxima' : 'emdia', dias, texto: `Vence em ${dias} dias` };
}
export function pendencias(db, hoje) {
  const l = db.movimentos.filter(m => m.status === 'pendente' && !m.cartao_id).map(m => ({ id: m.id, tipo: m.tipo, nome: m.contraparte || m.descricao, descricao: m.descricao, valor: Number(m.valor), data: m.data, mov: m }));
  for (const f of faturas(db)) for (const x of f.faturas) if (x.aberto > 0 && x.vencimento <= somaDias(hoje, 45)) l.push({ id: f.cartao.id + x.mes, tipo: 'despesa', nome: `Fatura ${f.cartao.nome}`, descricao: nomeMes(x.mes), valor: x.aberto, data: x.vencimento, fatura: { cartao_id: f.cartao.id, mes: x.mes } });
  return l.map(p => ({ ...p, situacao: situacao(p.data, hoje) })).sort((a, b) => a.data < b.data ? -1 : 1);
}
export function pagar(m, data, conta_id) {
  const ops = [{ op: 'update', tabela: 'movimentos', id: m.id, dados: { status: 'pago', data, conta_id: conta_id ?? m.conta_id ?? null } }];
  if (m.repete === 'mensal') {
    const venc = m.vencimento || m.data, dia = m.dia_repeticao || +venc.slice(8);
    const { id, user_id, criado_em, ...resto } = m, prox = diaNoMes(somaMes(mesDe(venc), 1), dia);
    ops.push({ op: 'insert', tabela: 'movimentos', dados: { ...resto, status: 'pendente', data: prox, vencimento: prox, dia_repeticao: dia } });
    ops[0].dados.repete = 'nenhuma';
  }
  return ops;
}

// ---------- investimentos ----------
export const FAIXAS = [
  { id: 'rf_diaria', classe: 'fixa', nome: 'Liquidez diária', ex: 'Tesouro Selic, CDB com resgate no dia' },
  { id: 'rf_curto', classe: 'fixa', nome: 'Resgate em até 1 ano', ex: 'CDB, LCI e LCA de prazo curto' },
  { id: 'rf_medio', classe: 'fixa', nome: 'Resgate de 1 a 3 anos', ex: 'CDB, LCI, LCA, Tesouro' },
  { id: 'rf_longo', classe: 'fixa', nome: 'Resgate acima de 3 anos', ex: 'Tesouro IPCA+, debêntures' },
  { id: 'fiis', classe: 'variavel', nome: 'FIIs', ex: 'Fundos imobiliários' },
  { id: 'etfs', classe: 'variavel', nome: 'ETFs', ex: 'Fundos de índice' },
  { id: 'acoes', classe: 'variavel', nome: 'Ações', ex: 'Empresas da bolsa' },
];
export function carteira(db) {
  const total = soma(db.investimentos, i => i.atual), aplicado = soma(db.investimentos, i => i.aplicado);
  const faixas = FAIXAS.map(f => { const itens = db.investimentos.filter(i => i.faixa === f.id), atual = soma(itens, i => i.atual), meta = db.metas.find(m => m.faixa === f.id); return { ...f, itens, atual, parte: total ? atual / total : 0, meta: meta ? Number(meta.percentual) / 100 : null }; });
  const classe = c => { const l = faixas.filter(f => f.classe === c), comMeta = l.filter(f => f.meta !== null); return { atual: soma(l, f => f.atual), parte: total ? soma(l, f => f.atual) / total : 0, meta: comMeta.length ? comMeta.reduce((a, f) => a + f.meta, 0) : null }; };
  const variavel = classe('variavel');
  return { total, aplicado, rendimento: cent(total - aplicado), faixas, fixa: classe('fixa'), variavel, acima: variavel.meta !== null && variavel.parte > variavel.meta + .005, somaMetas: Math.round(faixas.reduce((a, f) => a + (f.meta || 0), 0) * 1000) / 10 };
}
export function dividas(db) {
  const l = db.dividas.map(d => { const faltam = Math.max(0, d.total_parcelas - d.parcelas_pagas); return { ...d, faltam, saldo: cent(faltam * d.valor_parcela), feito: d.total_parcelas ? d.parcelas_pagas / d.total_parcelas : 0 }; });
  return { lista: l, total: soma(l, d => d.saldo) };
}

// ---------- orçamento, recorrência e previsão ----------
export function orcamento(db, mes) {
  const gasto = Object.fromEntries(resumoMes(db, mes).porCategoria.map(c => [c.categoria, c.valor]));
  return db.orcamentos.filter(o => o.limite > 0).map(o => { const g = gasto[o.categoria] || 0, uso = g / o.limite; return { ...o, gasto: g, resta: cent(o.limite - g), uso, estado: uso > 1 ? 'estourado' : uso >= .8 ? 'atencao' : 'ok' }; }).sort((a, b) => b.uso - a.uso);
}
export function recorrentes(db, hoje) {
  const desde = somaMes(mesDe(hoje), -5), g = {};
  for (const m of db.movimentos) {
    if (m.tipo !== 'despesa' || !realizado(m) || (m.parcelas || 1) > 1 || mesDe(m.data) < desde || m.data > hoje) continue;
    (g[norm(m.descricao)] ??= []).push(m);
  }
  return Object.entries(g).map(([chave, l]) => {
    const porMes = {}; l.forEach(m => porMes[mesDe(m.data)] = cent((porMes[mesDe(m.data)] || 0) + Number(m.valor)));
    const v = Object.values(porMes), media = cent(soma(v) / v.length), ult = l.reduce((a, b) => a.data > b.data ? a : b);
    return { chave, descricao: ult.descricao, categoria: ult.categoria, meses: v.length, media, fixo: Math.max(...v) - Math.min(...v) <= media * .1, ultima: ult.data, proxima: diaNoMes(somaMes(mesDe(ult.data), 1), +ult.data.slice(8)) };
  }).filter(r => r.meses >= 3).sort((a, b) => b.media - a.media);
}
export function previsao(db, hoje, n = 6) {
  const atual = mesDe(hoje), rec = recorrentes(db, hoje), chavesRec = new Set(rec.map(r => r.chave));
  const mensais = db.movimentos.filter(m => m.tipo === 'despesa' && m.repete === 'mensal' && m.status === 'pendente'), chavesMensais = new Set(mensais.map(m => norm(m.descricao)));
  const fechados = [1, 2, 3].map(i => somaMes(atual, -i)).map(m => ({ r: resumoMes(db, m), itens: itensDoMes(db, m, 'despesa') })).filter(x => x.r.receitas || x.r.despesas);
  const div = Math.max(1, fechados.length), ehVariavel = i => i.de === 1 && !chavesRec.has(norm(i.mov.descricao)) && !chavesMensais.has(norm(i.mov.descricao));
  const mediaVar = cent(soma(fechados, x => soma(x.itens.filter(ehVariavel), i => i.valor)) / div), mediaRec = cent(soma(fechados, x => x.r.receitas) / div);
  const pend = pendencias(db, hoje).filter(p => mesDe(p.data) <= atual);
  let saldo = cent(saldos(db).total + soma(pend, p => p.tipo === 'receita' ? p.valor : -p.valor));
  const inicio = saldo, meses = [];
  for (let k = 1; k <= n; k++) {
    const mes = somaMes(atual, k), itens = [], rcb = [];
    for (const m of db.movimentos) for (const p of parcelasDe(m, db)) if (p.mes === mes) (m.tipo === 'despesa' ? itens : rcb).push({ ...p, mov: m });
    const tem = new Set(itens.map(i => norm(i.mov.descricao)));
    const lancado = soma(itens, i => i.valor);
    const recor = cent(soma(mensais.filter(m => mesDe(m.data) < mes && !tem.has(norm(m.descricao))), m => m.valor) + soma(rec.filter(r => !chavesMensais.has(r.chave) && !tem.has(r.chave)), r => r.media));
    const variavel = Math.max(0, cent(mediaVar - soma(itens.filter(ehVariavel), i => i.valor)));
    const despesas = cent(lancado + recor + variavel), receitas = Math.max(mediaRec, soma(rcb, i => i.valor));
    saldo = cent(saldo + receitas - despesas);
    meses.push({ mes, lancado, recorrentes: recor, variavel, despesas, receitas, saldo });
  }
  return { inicio, meses, mesesBase: fechados.length };
}
export function alertas(db, hoje) {
  const a = [];
  for (const o of orcamento(db, mesDe(hoje))) if (o.estado !== 'ok') a.push({ nivel: o.estado === 'estourado' ? 'critico' : 'aviso', texto: o.estado === 'estourado' ? `${o.categoria} passou do limite em ${brl(-o.resta)}` : `${o.categoria} já usou ${Math.round(o.uso * 100)}% do limite`, ir: 'orcamento' });
  for (const p of pendencias(db, hoje)) if (p.situacao.chave !== 'emdia') a.push({ nivel: p.situacao.chave === 'atrasada' && p.tipo === 'despesa' ? 'critico' : 'aviso', texto: `${p.nome}: ${brl(p.valor)}, ${p.tipo === 'receita' ? p.situacao.texto.replace('Vence', 'a receber').toLowerCase() : p.situacao.texto.toLowerCase()}`, ir: p.fatura ? 'cartoes' : 'contas' });
  for (const f of faturas(db)) if (f.cartao.limite > 0 && f.usado / f.cartao.limite >= .8) a.push({ nivel: 'aviso', texto: `${f.cartao.nome} já usou ${Math.round(f.usado / f.cartao.limite * 100)}% do limite`, ir: 'cartoes' });
  const c = carteira(db); if (c.acima) a.push({ nivel: 'aviso', texto: `Renda variável está em ${Math.round(c.variavel.parte * 100)}% da carteira, acima da sua meta de ${Math.round(c.variavel.meta * 100)}%`, ir: 'investimentos' });
  return a.sort((x, y) => (x.nivel === 'critico' ? 0 : 1) - (y.nivel === 'critico' ? 0 : 1));
}
export function resumoTexto(db, mes, hoje) {
  const r = resumoMes(db, mes), ant = resumoMes(db, somaMes(mes, -1)), l = [];
  if (!r.receitas && !r.despesas) return [`Nenhum lançamento em ${nomeMes(mes)}.`];
  l.push(r.saldo >= 0 ? `Sobraram ${brl(r.saldo)}: entraram ${brl(r.receitas)} e saíram ${brl(r.despesas)}.` : `Faltaram ${brl(-r.saldo)}: entraram ${brl(r.receitas)} e saíram ${brl(r.despesas)}.`);
  if (r.porCategoria[0]) l.push(`O maior gasto foi com ${r.porCategoria[0].categoria}, ${brl(r.porCategoria[0].valor)} (${Math.round(r.porCategoria[0].valor / r.despesas * 100)}% das despesas).`);
  if (ant.despesas > 0) { const d = (r.despesas - ant.despesas) / ant.despesas; l.push(Math.abs(d) < .01 ? 'As despesas ficaram iguais às do mês anterior.' : `As despesas ${d > 0 ? 'subiram' : 'caíram'} ${Math.round(Math.abs(d) * 100)}% em relação ao mês anterior.`); }
  if (r.economia !== null) l.push(`Você guardou ${Math.round(r.economia * 100)}% do que recebeu.`);
  return l;
}

// ---------- classificação ----------
const DIC = {
  'Alimentação': { Restaurante: 'almoco,jantar,restaurante,lanche,lanchonete,pizza,hamburguer,sushi,acai,cafe,cafeteria,sorvete,marmita,churrasco,bar', Mercado: 'mercado,supermercado,feira,hortifruti,padaria,acougue,pao,mercadinho,atacadao', Delivery: 'ifood,rappi,delivery' },
  'Moradia': { Aluguel: 'aluguel,condominio,financiamento da casa', Contas: 'luz,energia,agua,gas,internet,wifi,telefone,celular,conta de luz,conta de agua', Casa: 'faxina,diarista,movel,moveis,reforma,conserto,material de limpeza' },
  'Transporte': { 'Combustível': 'gasolina,combustivel,etanol,alcool,diesel,posto', Aplicativo: 'uber,99,taxi,corrida', Carro: 'estacionamento,pedagio,oficina,mecanico,seguro do carro,lavagem', Transporte: 'onibus,metro,passagem,vlt,bilhete' },
  'Saúde': { 'Farmácia': 'farmacia,remedio,remedios', Consultas: 'medico,medica,consulta,dentista,psicologa,psicologo,terapia,exame,exames', Plano: 'plano de saude', Bem_estar: 'academia,pilates,personal' },
  'Educação': { Cursos: 'curso,faculdade,mensalidade,escola,aula,aulas,workshop', Material: 'livro,livros,apostila,papelaria' },
  'Lazer': { 'Saídas': 'cinema,show,festa,teatro,balada,ingresso,passeio,parque', Viagem: 'viagem,hotel,airbnb,hospedagem', Jogos: 'jogo,jogos' },
  'Compras': { Roupas: 'roupa,roupas,sapato,tenis,camisa,camiseta,vestido,calca,bolsa', Online: 'shopee,amazon,shein,mercado livre,magalu', 'Eletrônicos': 'notebook,fone,monitor,teclado,mouse', Beleza: 'maquiagem,perfume,cabelo,salao,unha,cosmetico', Presentes: 'presente,presentes' },
  'Assinaturas': { Streaming: 'netflix,spotify,disney,hbo,max,prime video,youtube premium,globoplay,deezer', Software: 'figma,adobe,canva,chatgpt,claude,icloud,google one,dropbox,assinatura' },
  'Impostos': { Impostos: 'imposto,impostos,iptu,ipva,irpf,imposto de renda,das,mei,inss,licenciamento,multa,taxa' },
  'Investimentos': { Aportes: 'investimento,investimentos,investi,aporte,cdb,tesouro,tesouro direto,poupanca,acoes,fundo imobiliario,fii,fiis,etf,etfs,lci,lca,renda fixa,previdencia,cripto,bitcoin' },
};
const DIC_R = { 'Salário': 'salario,pagamento da empresa,decimo terceiro,13o,ferias', 'Comissões': 'comissao,comissoes', 'Vendas': 'venda,vendas,vendi', 'Serviços': 'servico,servicos,projeto,cliente,consultoria,landing page,site,logo', 'Renda extra': 'freela,freelance,bico,renda extra,extra,aluguel' };
const tem = (t, w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(t);
const INDICE = Object.entries(DIC).flatMap(([c, s]) => Object.entries(s).flatMap(([sub, ps]) => ps.split(',').map(w => ({ w, c, sub: sub.replace('Bem_estar', 'Bem-estar') })))).sort((a, b) => b.w.length - a.w.length);
const INDICE_R = Object.entries(DIC_R).flatMap(([c, ps]) => ps.split(',').map(w => ({ w, c, sub: '' }))).sort((a, b) => b.w.length - a.w.length);
export function classificar(descricao, tipo = 'despesa', regras = []) {
  const t = norm(descricao), validas = tipo === 'receita' ? CATEGORIAS_RECEITA : CATEGORIAS;
  const r = regras.filter(r => validas.includes(r.categoria) && tem(t, norm(r.palavra))).sort((a, b) => b.palavra.length - a.palavra.length)[0];
  if (r) return { categoria: r.categoria, subcategoria: r.subcategoria || '', certeza: true };
  const x = (tipo === 'receita' ? INDICE_R : INDICE).find(i => tem(t, i.w));
  return x ? { categoria: x.c, subcategoria: x.sub, certeza: true } : { categoria: tipo === 'receita' ? 'Outras entradas' : 'Outros', subcategoria: '', certeza: false };
}

// ---------- leitura da mensagem ----------
const NUM = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)';
const numero = s => /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) ? parseFloat(s.replace(/\./g, '').replace(',', '.')) : parseFloat(s.replace(',', '.'));
const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];

function lerData(t, hoje, futuro) {
  let m;
  const usa = (data, trecho) => ({ data, resto: t.replace(trecho, ' ') });
  if ((m = t.match(/\b(?:no dia |dia |em )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/))) {
    const [, d, me, a] = m;
    if (+me >= 1 && +me <= 12 && +d >= 1 && +d <= 31) {
      let ano = a ? (a.length === 2 ? 2000 + +a : +a) : +hoje.slice(0, 4);
      let x = diaNoMes(`${ano}-${p2(me)}`, +d);
      if (!a && !futuro && x > hoje) x = diaNoMes(`${ano - 1}-${p2(me)}`, +d);
      if (!a && futuro && x < hoje) x = diaNoMes(`${ano + 1}-${p2(me)}`, +d);
      return usa(x, m[0]);
    }
  }
  if ((m = t.match(/\b(?:no |todo )?dia (\d{1,2})\b/)) && +m[1] >= 1 && +m[1] <= 31) {
    let x = diaNoMes(mesDe(hoje), +m[1]);
    if (!futuro && x > hoje) x = diaNoMes(somaMes(mesDe(hoje), -1), +m[1]);
    if (futuro && x < hoje) x = diaNoMes(somaMes(mesDe(hoje), 1), +m[1]);
    return usa(x, m[0]);
  }
  if ((m = t.match(/\banteontem\b/))) return usa(somaDias(hoje, -2), m[0]);
  if ((m = t.match(/\bontem\b/))) return usa(somaDias(hoje, -1), m[0]);
  if ((m = t.match(/\bamanha\b/))) return usa(somaDias(hoje, 1), m[0]);
  if ((m = t.match(/\b(?:agora|hoje)\b/))) return usa(hoje, m[0]);
  if ((m = t.match(/\b(?:na |no |nesta |neste |essa |esse |proxima |proximo )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:[- ]feira)?(?: passad[ao])?\b/))) {
    const dif = SEMANA.indexOf(m[1]) - new Date(hoje + 'T12:00:00Z').getUTCDay();
    return usa(somaDias(hoje, futuro ? (dif + 7) % 7 || 7 : -((7 - dif) % 7 || (/passad/.test(m[0]) ? 7 : 0))), m[0]);
  }
  return { data: hoje, resto: t };
}
const RECEITA = /\b(recebi|ganhei|entrou|entraram|caiu|vendi|faturei|receita|vou receber|a receber|me pagou|me pagaram)\b/;
const DESPESA = /\b(gastei|paguei|comprei|torrei|investi|apliquei|assinei|gasto|despesa|compra|saiu|vou pagar|tenho que pagar|preciso pagar|a pagar|pagar)\b/;
const FUTURO = /\b(vou pagar|tenho que pagar|preciso pagar|a pagar|vou receber|a receber|vence|vencimento|agendar|pagar)\b/;

function periodo(t, hoje) {
  const mes = mesDe(hoje);
  if (/\bhoje\b/.test(t)) return { de: hoje, ate: hoje, nome: 'hoje' };
  if (/\bontem\b/.test(t)) { const o = somaDias(hoje, -1); return { de: o, ate: o, nome: 'ontem' }; }
  if (/\bsemana\b/.test(t)) return { de: somaDias(hoje, -6), ate: hoje, nome: 'nos últimos 7 dias' };
  if (/\bmes passado\b/.test(t)) return { mes: somaMes(mes, -1), nome: `em ${nomeMes(somaMes(mes, -1))}` };
  if (/\b(este|esse|neste|nesse|no|do) ano\b/.test(t)) return { ano: hoje.slice(0, 4), nome: `em ${hoje.slice(0, 4)}` };
  const i = MESES.findIndex(m => tem(t, norm(m)));
  if (i >= 0) { const a = t.match(/\b(20\d{2})\b/); let x = `${a ? a[1] : hoje.slice(0, 4)}-${p2(i + 1)}`; if (!a && x > mes) x = somaMes(x, -12); return { mes: x, nome: `em ${nomeMes(x)}` }; }
  return { mes, nome: `em ${nomeMes(mes)}` };
}
function itensPeriodo(db, p, tipo) {
  if (p.mes) return itensDoMes(db, p.mes, tipo);
  if (p.ano) return Array.from({ length: 12 }, (_, i) => itensDoMes(db, `${p.ano}-${p2(i + 1)}`, tipo)).flat();
  return db.movimentos.filter(m => m.tipo === tipo && realizado(m) && m.data >= p.de && m.data <= p.ate).map(m => ({ mov: m, valor: Number(m.valor) }));
}

export function interpretar(texto, db, hoje) {
  const bruto = String(texto || '').trim(), t0 = norm(bruto).replace(/[!]+/g, '');
  if (!t0) return { acao: 'desconhecido' };
  if (/^(ajuda|help|menu|oi|ola|bom dia|boa tarde|boa noite|comandos)\b/.test(t0)) return { acao: 'ajuda' };
  if (/^(desfaz|desfazer|apaga|apagar|cancela|cancelar|exclui|excluir)( (o |a )?(ultim[oa]|isso|lancamento).*)?$/.test(t0)) return { acao: 'desfazer' };

  // consultas
  const pergunta = /\?|^(quanto|quanta|qual|quais|me mostra|mostra|mostre|faca|faz|manda|me manda|ver|resumo|saldo|extrato|quem)\b|\bresumo\b/.test(t0);
  if (pergunta) {
    if (/\bresumo|balanco|como (foi|esta)/.test(t0)) return { acao: 'consulta', tipo: 'resumo', periodo: periodo(t0, hoje) };
    if (/\b(vence|vencem|vencendo|vencer|a pagar|atrasad[ao]s?|contas? (da|desta|dessa) semana|tenho (que|pra) pagar)\b/.test(t0)) return { acao: 'consulta', tipo: 'vencimentos', dias: /\bhoje\b/.test(t0) ? 0 : /\bmes\b/.test(t0) ? 30 : 7, so: 'despesa' };
    if (/\ba receber|vou receber\b/.test(t0)) return { acao: 'consulta', tipo: 'vencimentos', dias: 30, so: 'receita' };
    if (/\b(limite|fatura|cartao|cartoes)\b/.test(t0)) return { acao: 'consulta', tipo: 'cartoes' };
    if (/\b(saldo|disponivel|tenho|sobrou|sobra)\b/.test(t0)) return { acao: 'consulta', tipo: 'saldo' };
    if (/\b(recebi|ganhei|entrou|receitas?|faturei)\b/.test(t0)) return { acao: 'consulta', tipo: 'receitas', periodo: periodo(t0, hoje) };
    if (/\b(gastei|gasto|gastos|despesas?|paguei|gastando)\b/.test(t0)) {
      const p = periodo(t0, hoje), categoria = CATEGORIAS.find(c => tem(t0, norm(c)));
      if (categoria) return { acao: 'consulta', tipo: 'gastos', periodo: p, categoria };
      const m = t0.match(/\b(?:com|em|no|na|de)\s+(?!este|esse|hoje|ontem|total|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|mes|ano|semana|20)([a-z0-9 ]+?)(?=\s+(?:este|esse|neste|nesse|hoje|ontem|mes|em|no|na|nos|nas|ultim|essa|esta|nesta)\b|\?|$)/);
      return { acao: 'consulta', tipo: 'gastos', periodo: p, termo: m ? m[1].trim() : null };
    }
    if (!new RegExp(NUM).test(t0)) return { acao: 'desconhecido' };
  }
  if (/\bnao (paguei|recebi|gastei|comprei)\b/.test(t0)) return { acao: 'desconhecido' };

  // lançamentos
  const futuro = FUTURO.test(t0) && !/\b(paguei|recebi|gastei|comprei)\b/.test(t0);
  let tipo = RECEITA.test(t0) ? 'receita' : DESPESA.test(t0) || futuro ? 'despesa' : null;
  if (/\b(gastei|paguei|comprei)\b/.test(t0)) tipo = 'despesa';
  let parcelas = 1, t = t0, m;
  if ((m = t.match(/\b(?:em |de )?(\d{1,2}) ?(?:x|vezes|parcelas)\b(?: (?:de|sem juros)\b)?/))) { parcelas = Math.min(72, Math.max(1, +m[1])); t = t.replace(m[0], / de$/.test(m[0]) ? ' parcelade ' : ' '); }
  const lida = lerData(t, hoje, futuro); t = lida.resto;
  let valor = null;
  const padroes = [new RegExp(`r\\$ ?${NUM}( mil)?`), new RegExp(`\\b${NUM}( mil)? ?(?:reais|real|conto|contos|pila|pilas)\\b(?: e (\\d{1,2}) centavos)?`), new RegExp(`(?<![\\w.,/])${NUM}( mil)?(?![\\w/])`)];
  for (const re of padroes) if ((m = t.match(re))) { valor = numero(m[1]) * (m[2] ? 1000 : 1) + (m[3] ? +m[3] / 100 : 0); t = t.replace(m[0], ' '); break; }
  if (!valor || valor > 1e9) return { acao: 'desconhecido', motivo: tipo ? 'valor' : null };
  if (/parcelade/.test(t)) { valor *= parcelas; t = t.replace('parcelade', ' '); }
  valor = cent(valor);

  if (/\bfatura\b/.test(t) && tipo !== 'receita') {
    const c = db.cartoes.find(c => tem(t, norm(c.nome))) || (db.cartoes.length === 1 ? db.cartoes[0] : null);
    return c && !futuro ? { acao: 'pagar_fatura', cartao: c, valor, data: lida.data } : { acao: 'desconhecido', motivo: 'cartao' };
  }
  const cartaoCitado = [...db.cartoes].sort((a, b) => b.nome.length - a.nome.length).find(c => tem(t, norm(c.nome)));
  const contaCitada = [...db.contas].sort((a, b) => b.nome.length - a.nome.length).find(c => tem(t, norm(c.nome)));
  let forma = /\bpix\b/.test(t) ? 'Pix' : /\bdebito\b/.test(t) ? 'Débito' : /\b(credito|cartao)\b/.test(t) ? 'Crédito' : /\b(dinheiro|especie)\b/.test(t) ? 'Dinheiro' : /\bboleto\b/.test(t) ? 'Boleto' : /\b(transferencia|ted)\b/.test(t) ? 'Transferência' : null;
  if (!forma && (parcelas > 1 || (cartaoCitado && !contaCitada))) forma = 'Crédito';
  const cartao = tipo !== 'receita' && forma === 'Crédito' ? cartaoCitado || (db.cartoes.length === 1 ? db.cartoes[0] : null) : null;
  if (tipo !== 'receita' && forma === 'Crédito' && !cartao) return { acao: 'desconhecido', motivo: 'cartao' };
  for (const c of [cartaoCitado, contaCitada]) if (c) t = t.replace(norm(c.nome), ' ');
  const mensal = /\b(todo mes|mensal|por mes|todo dia)\b/.test(t0);
  t = t.replace(/\b(todo mes|mensal|por mes|via|usando|cartao(?: de credito)?|credito|debito|pix|boleto|em especie|dinheiro|transferencia|ted|sem juros|a vista|parcelad[oa]|vou pagar|tenho que pagar|preciso pagar|a pagar|vou receber|a receber|vencimento|vence|agendar)\b/g, ' ')
       .replace(/\b(eu|ja|gastei|paguei|comprei|torrei|recebi|ganhei|entrou|entraram|caiu|vendi|faturei|apliquei|investi|pagar|gasto|despesa|receita|saiu|me pagou|me pagaram|reais|real)\b/g, ' ').replace(/[?.,;:$]+/g, ' ').replace(/\s+/g, ' ').trim();
  const PREP = /^(o|a|os|as|um|uma|uns|umas|no|na|nos|nas|de|do|da|dos|das|com|em|pro|pra|pros|pras|para|por|pelo|pela|e|ao|meu|minha|que|foi)\s+|^(o|a|um|uma|no|na|de|do|da|com|em|pro|pra|para|por|e|ao)$/;
  const FIM = /\s+(o|a|no|na|nos|nas|de|do|da|com|em|pro|pra|para|por|e|ao|pelo|pela)$/;
  while (PREP.test(t)) t = t.replace(PREP, '').trim();
  while (FIM.test(t)) t = t.replace(FIM, '').trim();
  // devolve os acentos do texto original
  const original = bruto.split(/\s+/), desc = maiuscula(t.split(' ').filter(Boolean).map(w => (original.find(o => norm(o).replace(/[^a-z0-9]/g, '') === w.replace(/[^a-z0-9]/g, '')) || w).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).join(' '));
  let cl = classificar(desc || t0, tipo || 'despesa', db.regras);
  if (!tipo) { const r = classificar(desc, 'receita', db.regras); if (r.certeza && !cl.certeza) { tipo = 'receita'; cl = r; } else if (cl.certeza) tipo = 'despesa'; else return { acao: 'desconhecido', motivo: 'tipo', valor, descricao: desc }; }
  if (/\bvendi\b/.test(t0)) cl = { categoria: 'Vendas', subcategoria: '', certeza: true };
  if (/\b(investi|apliquei)\b/.test(t0)) cl = { categoria: 'Investimentos', subcategoria: 'Aportes', certeza: true };
  const descricao = desc || (cl.certeza ? cl.categoria : tipo === 'receita' ? 'Receita' : 'Despesa');
  const conta = contaCitada || (forma === 'Crédito' ? null : db.contas[0]);
  return { acao: 'lancar', certeza: cl.certeza, mov: { tipo, data: lida.data, vencimento: futuro ? lida.data : null, descricao, contraparte: '', categoria: cl.categoria, subcategoria: cl.subcategoria, valor, forma: forma || '', conta_id: cartao ? null : conta?.id ?? null, cartao_id: cartao?.id ?? null, parcelas: cartao ? parcelas : 1, status: futuro ? 'pendente' : 'pago', repete: mensal && futuro ? 'mensal' : 'nenhuma', dia_repeticao: mensal && futuro ? +lida.data.slice(8) : null, observacoes: '' } };
}

// ---------- respostas ----------
export const AJUDA = `Escreva como você falaria:\n\n• gastei 35 no almoço\n• recebi 2.500 de salário\n• comprei tênis de 300 em 3x no cartão\n• tenho que pagar 120 de luz dia 10\n\nPara consultar:\n• quanto gastei este mês?\n• qual meu saldo?\n• quais contas vencem esta semana?\n• resumo do mês\n\nErrou? Mande "desfazer".`;
const aplicaLocal = (db, ops) => { const n = { ...db }; for (const o of ops) { n[o.tabela] = o.op === 'insert' ? [...n[o.tabela], { id: '_novo', ...o.dados }] : o.op === 'update' ? n[o.tabela].map(x => x.id === o.id ? { ...x, ...o.dados } : x) : n[o.tabela].filter(x => x.id !== o.id); } return n; };
function avisoOrcamento(db, categoria, mes) { const o = orcamento(db, mes).find(o => o.categoria === categoria); return !o || o.estado === 'ok' ? '' : o.estado === 'estourado' ? `\n\n⚠️ ${categoria} passou do limite em ${brl(-o.resta)}.` : `\n\n⚠️ ${categoria} já usou ${Math.round(o.uso * 100)}% do limite.`; }

export function executar(i, db, hoje, ultimo = null) {
  const nada = resposta => ({ resposta, ops: [] });
  if (i.acao === 'ajuda') return nada(AJUDA);
  if (i.acao === 'desfazer') return ultimo ? { resposta: `Lançamento apagado: ${ultimo.descricao}, ${brl(ultimo.valor)}.`, ops: [{ op: 'delete', tabela: 'movimentos', id: ultimo.id }] } : nada('Não há lançamento recente feito por aqui para desfazer.');
  if (i.acao === 'pagar_fatura') {
    const f = faturas(db).find(f => f.cartao.id === i.cartao.id), alvo = f.faturas.find(x => x.aberto > 0);
    if (!alvo) return nada(`O cartão ${i.cartao.nome} não tem fatura em aberto.`);
    const resta = cent(alvo.aberto - i.valor);
    if (resta < 0) return nada(`A fatura de ${nomeMes(alvo.mes)} do ${i.cartao.nome} tem ${brl(alvo.aberto)} em aberto, menos que ${brl(i.valor)}. Confira o valor e mande de novo.`);
    return { ops: [{ op: 'insert', tabela: 'pagamentos', dados: { cartao_id: i.cartao.id, mes: alvo.mes + '-01', valor: i.valor, data: i.data, conta_id: db.contas[0]?.id ?? null } }], resposta: `✅ Pagamento de fatura registrado!\n\nCartão: ${i.cartao.nome}\nFatura: ${nomeMes(alvo.mes)}\nValor: ${brl(i.valor)}\n${resta > 0 ? `Ainda em aberto: ${brl(resta)}` : 'Fatura quitada.'}` };
  }
  if (i.acao === 'lancar') {
    const m = i.mov;
    if (m.status === 'pago' && !m.cartao_id) { // já existe conta pendente igual? Dá baixa nela em vez de duplicar.
      const k = norm(m.descricao), p = db.movimentos.filter(x => x.status === 'pendente' && x.tipo === m.tipo && !x.cartao_id && Math.abs(difDias(x.data, m.data)) <= 35 && Math.abs(x.valor - m.valor) <= x.valor * .1 && [x.descricao, x.contraparte].some(d => d && (tem(norm(d), k) || tem(k, norm(d))))).sort((a, b) => Math.abs(difDias(a.data, m.data)) - Math.abs(difDias(b.data, m.data)))[0];
      if (p) { const ops = pagar(p, m.data, m.conta_id); ops[0].dados.valor = m.valor; return { ops, baixa: true, resposta: `✅ Conta ${m.tipo === 'receita' ? 'recebida' : 'paga'}!\n\n${p.descricao} estava pendente e foi marcada como ${m.tipo === 'receita' ? 'recebida' : 'paga'}.\nValor: ${brl(m.valor)}\nData: ${dataBR(m.data)}\n\nSaldo: ${brl(saldos(aplicaLocal(db, ops)).total)}` }; }
    }
    const ops = [{ op: 'insert', tabela: 'movimentos', dados: m }], depois = aplicaLocal(db, ops), R = m.tipo === 'receita';
    let r = `✅ ${m.status === 'pendente' ? (R ? 'Conta a receber' : 'Conta a pagar') : R ? 'Receita' : 'Despesa'} registrada com sucesso!\n\nDescrição: ${m.descricao}\nValor: ${brl(m.valor)}\nCategoria: ${m.categoria}\n${m.status === 'pendente' ? 'Vencimento' : 'Data'}: ${dataBR(m.data)}`;
    if (m.cartao_id) { const c = db.cartoes.find(c => c.id === m.cartao_id), p = parcelasDe(m, db); r += `\nCartão: ${c.nome}${p.length > 1 ? `, ${p.length}x de ${brl(p[p.length - 1].valor)}` : ''}\n\nEntra na fatura de ${nomeMes(p[0].mes)}.`; r += R ? '' : avisoOrcamento(depois, m.categoria, p[0].mes); }
    else if (m.status === 'pago') { r += `\n\nSeu saldo foi atualizado: ${brl(saldos(depois).total)}`; if (!R) r += avisoOrcamento(depois, m.categoria, mesDe(m.data)); }
    return { ops, resposta: r };
  }
  if (i.acao === 'consulta') {
    if (i.tipo === 'saldo') { const s = saldos(db); return nada(`Saldo disponível: ${brl(s.total)}${s.contas.length > 1 ? '\n\n' + s.contas.map(c => `${c.nome}: ${brl(c.saldo)}`).join('\n') : ''}${s.semConta ? `\nSem conta definida: ${brl(s.semConta)}` : ''}`); }
    if (i.tipo === 'cartoes') { const f = faturas(db); return nada(f.length ? f.map(x => { const a = x.faturas.find(y => y.aberto > 0); return `${x.cartao.nome}\nLimite disponível: ${brl(x.disponivel)}${a ? `\nPróxima fatura: ${brl(a.aberto)}, vence ${dataBR(a.vencimento)}` : '\nSem fatura em aberto'}`; }).join('\n\n') : 'Você ainda não cadastrou cartões.'); }
    if (i.tipo === 'vencimentos') {
      const l = pendencias(db, hoje).filter(p => p.tipo === i.so && p.situacao.dias <= i.dias), quando = i.dias === 0 ? 'hoje' : `nos próximos ${i.dias} dias`;
      return nada(l.length ? `${i.so === 'despesa' ? 'Contas a pagar' : 'Valores a receber'} ${quando}:\n\n${l.map(p => `${p.situacao.chave === 'atrasada' ? '🔴 ' : ''}${dataBR(p.data).slice(0, 5)} ${p.nome}: ${brl(p.valor)}`).join('\n')}\n\nTotal: ${brl(soma(l, p => p.valor))}` : `${i.so === 'despesa' ? 'Nenhuma conta a pagar' : 'Nada a receber'} ${quando}.`);
    }
    if (i.tipo === 'resumo') {
      const mes = i.periodo.mes || mesDe(hoje), r = resumoMes(db, mes), at = mes === mesDe(hoje) ? alertas(db, hoje).slice(0, 4) : [];
      return nada(`📊 Resumo de ${nomeMes(mes)}\n\nReceitas: ${brl(r.receitas)}\nDespesas: ${brl(r.despesas)}\nResultado: ${brl(r.saldo)}${r.economia === null ? '' : `\nEconomia: ${Math.round(r.economia * 100)}%`}${r.porCategoria.length ? '\n\nMaiores gastos:\n' + r.porCategoria.slice(0, 5).map(c => `${c.categoria}: ${brl(c.valor)}`).join('\n') : ''}\n\nSaldo disponível: ${brl(saldos(db).total)}${at.length ? '\n\nAtenção:\n' + at.map(a => `• ${a.texto}`).join('\n') : ''}`);
    }
    const tipo = i.tipo === 'receitas' ? 'receita' : 'despesa'; let l = itensPeriodo(db, i.periodo, tipo);
    if (i.categoria) l = l.filter(x => x.mov.categoria === i.categoria);
    if (i.termo) l = l.filter(x => tem(norm(x.mov.descricao), i.termo) || tem(norm(x.mov.subcategoria), i.termo));
    const alvo = i.categoria || (i.termo && `"${i.termo}"`), total = soma(l, x => x.valor);
    let r = `Você ${tipo === 'receita' ? 'recebeu' : 'gastou'} ${brl(total)}${alvo ? ` com ${alvo}` : ''} ${i.periodo.nome}.`;
    if (!alvo && tipo === 'despesa' && l.length) r += '\n\n' + agrupa(l).slice(0, 5).map(c => `${c.categoria}: ${brl(c.valor)}`).join('\n');
    if (i.categoria && i.periodo.mes) { const o = orcamento(db, i.periodo.mes).find(o => o.categoria === i.categoria); if (o) r += `\nOrçamento: ${brl(o.limite)} (${Math.round(o.uso * 100)}% usado).`; }
    return nada(r);
  }
  return nada(i.motivo === 'cartao' ? (db.cartoes.length ? `Qual cartão? Mande de novo com o nome: ${db.cartoes.map(c => c.nome).join(', ')}.` : 'Você ainda não cadastrou cartões. Cadastre no app e mande de novo.')
    : i.motivo === 'valor' ? 'Não achei o valor. Tente assim: gastei 35 no almoço'
    : i.motivo === 'tipo' ? `${brl(i.valor)} foi gasto ou recebido? Mande, por exemplo: gastei ${String(i.valor).replace('.', ',')} ${i.descricao ? 'com ' + i.descricao.toLowerCase() : 'no almoço'}`
    : 'Não entendi. Mande "ajuda" para ver exemplos.');
}
export const processar = (texto, db, hoje, ultimo) => executar(interpretar(texto, db, hoje), db, hoje, ultimo);

import { useState, useRef, useLayoutEffect } from 'preact/hooks';
import { brl, nomeMes, MESES } from './core.js';
const curto = v => Math.abs(v) >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : String(Math.round(v));
const mm = m => MESES[+m.slice(5) - 1].slice(0, 3);
const passo = max => { const p = 10 ** Math.floor(Math.log10(max || 1)); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => max / x <= 4) || p * 10; };
function Base({ dados, max, min = 0, rotulo, dica, children }) {
  const ref = useRef(), [W, setW] = useState(640), [i, setI] = useState(null), H = 200, L = 52, B = 24, T = 10, st = passo(max - min), topo = Math.ceil((max || 1) / st) * st, chao = Math.floor(min / st) * st;
  const y = v => T + (H - T - B) * (1 - (v - chao) / (topo - chao || 1)), lw = (W - L) / dados.length, x = k => L + lw * (k + .5), linhas = []; for (let v = chao; v <= topo + st / 9; v += st) linhas.push(v);
  useLayoutEffect(() => { const o = new ResizeObserver(e => e[0].contentRect.width && setW(Math.round(e[0].contentRect.width))); o.observe(ref.current); return () => o.disconnect(); }, []);
  return <figure ref={ref} class="graf" onMouseLeave={() => setI(null)}><svg viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label={rotulo} style="width:100%;display:block">
    {linhas.map(v => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke={v === 0 ? '#D8D2DC' : '#F1EDF3'} /><text x={L - 8} y={y(v) + 4} text-anchor="end">{curto(v)}</text></g>)}
    {i !== null && <rect x={L + lw * i} y={T} width={lw} height={H - T - B} fill="#0B1F4B0a" />}
    {children({ x, y, lw })}
    {dados.map((d, k) => <g key={d.mes}><text x={x(k)} y={H - 6} text-anchor="middle">{lw < 30 ? mm(d.mes)[0] : mm(d.mes)}</text><rect x={L + lw * k} y="0" width={lw} height={H} fill="transparent" tabindex="0" aria-label={dica(d).join(', ')} onMouseEnter={() => setI(k)} onFocus={() => setI(k)} onBlur={() => setI(null)} onClick={() => setI(k)} /></g>)}
  </svg>{i !== null && <div class="dica" style={i < dados.length / 2 ? { right: 0 } : { left: L + 'px' }}>{dica(dados[i]).map((l, k) => <div key={k}>{k ? l : <b>{l}</b>}</div>)}</div>}</figure>;
}
const barra = (x, y0, y1, w) => { const h = y0 - y1, r = Math.min(4, h); return h <= 0 ? '' : `M${x},${y0}V${y1 + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${y0}Z`; };
export const Barras = ({ dados, nomes = ['Entrou', 'Saiu'] }) => <><div class="leg"><span><i style="background:#2F6BE0" />{nomes[0]}</span><span><i style="background:#DE6A2C" />{nomes[1]}</span></div>
  <Base dados={dados} max={Math.max(...dados.flatMap(d => [d.receitas, d.despesas]))} rotulo="Entradas e saídas por mês" dica={d => [nomeMes(d.mes), `${nomes[0]}: ${brl(d.receitas)}`, `${nomes[1]}: ${brl(d.despesas)}`]}>{({ x, y, lw }) => { const w = Math.min(18, lw * .34); return dados.map((d, k) => <g key={d.mes}><path d={barra(x(k) - w - 1, y(0), y(d.receitas), w)} fill="#2F6BE0" /><path d={barra(x(k) + 1, y(0), y(d.despesas), w)} fill="#DE6A2C" /></g>); }}</Base></>;
export const Linha = ({ dados, campo, nome }) => { const v = dados.map(d => d[campo]); return <Base dados={dados} max={Math.max(0, ...v)} min={Math.min(0, ...v)} rotulo={nome} dica={d => [nomeMes(d.mes), `${nome}: ${brl(d[campo])}`]}>{({ x, y }) => <><path d={v.map((a, k) => `${k ? 'L' : 'M'}${x(k)},${y(a)}`).join('')} fill="none" stroke="#2F6BE0" stroke-width="2.5" stroke-linejoin="round" />{v.map((a, k) => <circle key={k} cx={x(k)} cy={y(a)} r="4" fill={a < 0 ? '#C4183C' : '#2F6BE0'} stroke="#fff" stroke-width="2" />)}</>}</Base>; };
export const Colunas = ({ dados, cor, nome, marca }) => <Base dados={dados} max={Math.max(...dados.map(d => d.valor))} rotulo={`${nome} por mês`} dica={d => [nomeMes(d.mes), `${nome}: ${brl(d.valor)}`]}>{({ x, y, lw }) => { const w = Math.min(34, lw * .5); return dados.map((d, k) => <path key={d.mes} d={barra(x(k) - w / 2, y(0), y(d.valor), w)} fill={cor} opacity={marca && d.mes !== marca ? .45 : 1} />); }}</Base>;

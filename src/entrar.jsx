import { useState } from 'preact/hooks';
import { cliente } from './dados.js';

export function Entrar() {
  const [novo, setNovo] = useState(false), [e, setE] = useState(''), [s, setS] = useState(''), [msg, setMsg] = useState('');
  const vai = async ev => { ev.preventDefault(); setMsg(''); const a = (await cliente()).auth, { data, error } = novo ? await a.signUp({ email: e, password: s }) : await a.signInWithPassword({ email: e, password: s }); if (error) setMsg(error.message === 'Invalid login credentials' ? 'E-mail ou senha não conferem.' : error.message); else if (novo && !data.session) setMsg('Conta criada. Confirme pelo link no seu e-mail e volte para entrar.'); };
  return <form class="entrar fm" onSubmit={vai}><h1>{novo ? 'Criar conta' : 'Entrar no Trocado'}</h1><label>E-mail<input type="email" required value={e} onInput={x => setE(x.target.value)} autocomplete="email" /></label><label>Senha<input type="password" required minLength="8" value={s} onInput={x => setS(x.target.value)} autocomplete={novo ? 'new-password' : 'current-password'} /></label>{msg && <p role="alert">{msg}</p>}<button class="bt tot">{novo ? 'Criar conta' : 'Entrar'}</button><button type="button" class="lk" onClick={() => setNovo(!novo)}>{novo ? 'Já tenho conta' : 'Criar uma conta'}</button></form>;
}

import { useState } from 'preact/hooks';
import { cliente } from './dados.js';

const ERROS = { invalid_credentials: 'E-mail ou senha não conferem.', email_not_confirmed: 'Confirme sua conta pelo link que enviamos ao seu e-mail.', user_already_exists: 'Já existe uma conta com esse e-mail.', weak_password: 'Escolha uma senha mais forte, com 8 caracteres ou mais.', over_email_send_rate_limit: 'Muitos e-mails em pouco tempo. Tente de novo em alguns minutos.', same_password: 'Escolha uma senha diferente da anterior.' };
const diz = e => ERROS[e.code] || 'Não deu certo. Confira a conexão e tente de novo.';
const Capa = () => <div class="bloco"><h1>Trocado</h1><p style="margin-top:10px">Seu dinheiro, do jeito que você fala.</p></div>;

export function Entrar() {
  const [tela, setTela] = useState('entrar'), [e, setE] = useState(''), [s, setS] = useState(''), [msg, setMsg] = useState(''), [indo, setIndo] = useState(false), vai = t => { setTela(t); setMsg(''); };
  const enviar = async ev => {
    ev.preventDefault(); setMsg(''); setIndo(true);
    try {
      const a = (await cliente()).auth, volta = location.origin;
      const { data, error } = tela === 'criar' ? await a.signUp({ email: e, password: s, options: { emailRedirectTo: volta } }) : tela === 'esqueci' ? await a.resetPasswordForEmail(e, { redirectTo: volta }) : await a.signInWithPassword({ email: e, password: s });
      if (error) setMsg(diz(error)); else if (tela === 'criar' && !data.session) setMsg('Quase lá: abra o link que enviamos ao seu e-mail e volte para entrar.'); else if (tela === 'esqueci') setMsg('Se esse e-mail tiver conta, o link para trocar a senha chega em instantes.');
    } catch { setMsg(diz({})); }
    setIndo(false);
  };
  return <form class="entrar fm" onSubmit={enviar}><Capa /><label>E-mail<input type="email" required value={e} onInput={x => setE(x.target.value)} autocomplete="email" /></label>
    {tela !== 'esqueci' && <label>Senha<input type="password" required minLength="8" value={s} onInput={x => setS(x.target.value)} autocomplete={tela === 'criar' ? 'new-password' : 'current-password'} /></label>}
    {msg && <p role="alert" class="nota">{msg}</p>}<button class="bt tot" disabled={indo}>{{ entrar: 'Entrar', criar: 'Criar conta', esqueci: 'Enviar link' }[tela]}</button>
    {tela === 'entrar' ? <><button type="button" class="bt cl tot" onClick={() => vai('criar')}>Criar conta</button><button type="button" class="lk" style="text-align:center" onClick={() => vai('esqueci')}>Esqueci a senha</button></> : <button type="button" class="lk" style="text-align:center" onClick={() => vai('entrar')}>Já tenho conta</button>}</form>;
}
export function NovaSenha({ pronto }) {
  const [s, setS] = useState(''), [msg, setMsg] = useState('');
  return <form class="entrar fm" onSubmit={async ev => { ev.preventDefault(); const { error } = await (await cliente()).auth.updateUser({ password: s }); error ? setMsg(diz(error)) : pronto(); }}><Capa /><label>Nova senha<input type="password" required minLength="8" value={s} onInput={x => setS(x.target.value)} autocomplete="new-password" /></label>{msg && <p role="alert" class="nota">{msg}</p>}<button class="bt tot">Salvar senha</button></form>;
}

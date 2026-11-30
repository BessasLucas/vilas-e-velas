(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const dialog = $('salas'), form = $('sala-form'), espera = $('sala-espera');
  const api = new URL('api/salas', document.baseURI);
  const hospedado = 'https://vilas-e-velas-sao-telmo.pink-moth-5473.chatgpt.site/';
  const estatico = location.protocol === 'file:' || location.hostname.endsWith('.github.io');
  const chave = 'vivelas-salas-v1';
  let arquivo = {salas:{}};
  try { const salvo=JSON.parse(localStorage.getItem(chave)); if(salvo?.salas)arquivo=salvo; } catch {}
  let sessao=null, estado=null, entrar=false, enviando=false, timer=0, geracao=0;

  function persistir() {
    try {localStorage.setItem(chave,JSON.stringify(arquivo));} catch {}
  }
  function credencial(codigo) {
    if(!codigo)return null;
    try {return localStorage.getItem(chave+':'+codigo)||arquivo.salas[codigo];}
    catch {return arquivo.salas[codigo];}
  }
  function guardarAssento(codigo,token) {
    // A second tab can be playing another room. Its seat must survive this write.
    try {localStorage.setItem(chave+':'+codigo,token);} catch {}
    arquivo.salas[codigo]=token;arquivo.ultima=codigo;persistir();
  }
  function pedidoDeEntrada(codigo,nome,formato){
    const anterior=arquivo.pendente;
    if(anterior&&anterior.codigo===codigo&&anterior.nome===nome&&anterior.formato===formato)return anterior;
    const bytes=crypto.getRandomValues(new Uint8Array(32));
    const chaveEntrada=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
    arquivo.pendente={codigo,nome,formato,chaveEntrada};arquivo.nome=nome;persistir();
    return arquivo.pendente;
  }
  function endereco(codigo) {
    const url = new URL(location.href);url.search='';url.hash='';
    if(codigo)url.searchParams.set('sala',codigo);
    return url;
  }
  function nomeLocal(){return $('sala-nome').value.trim();}
  function aviso(texto='') {
    $('sala-estado').textContent=texto;
    const barra=$('sala-conexao');
    barra.textContent=texto;barra.hidden=!(texto && estado?.status==='jogando' && !dialog.open);
  }
  async function requisitar(path, body, token) {
    const headers={Accept:'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    if(body!==undefined)headers['Content-Type']='application/json';
    const resp=await fetch(api.href+path,{method:body===undefined?'GET':'POST',headers,
      body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(12000)});
    if(resp.status===204)return null;
    let dados;
    try {dados=await resp.json();} catch {throw new Error('O serviço de salas está indisponível. Tente novamente.');}
    if(!resp.ok){const error=new Error(dados.erro||'Não foi possível acessar a sala.');error.status=resp.status;throw error;}
    return dados;
  }
  function mostrarModo(usarCodigo) {
    entrar=usarCodigo;
    $('sala-modo-criar').setAttribute('aria-pressed',String(!entrar));
    $('sala-modo-entrar').setAttribute('aria-pressed',String(entrar));
    $('sala-linha-codigo').hidden=!entrar;$('sala-entrada').required=entrar;
    $('sala-linha-mapa').hidden=entrar;$('sala-confirmar').textContent=entrar?'Entrar na sala':'Criar sala';
    aviso();
  }
  function mostrarEntrada(codigo='') {
    if(estatico){location.assign(hospedado+(codigo?'?sala='+encodeURIComponent(codigo):'?online=1'));return;}
    form.hidden=false;espera.hidden=true;$('salas-titulo').textContent='Jogar com amigos';
    if(!codigo&&arquivo.pendente){codigo=arquivo.pendente.codigo;$('sala-mapa').value=arquivo.pendente.formato||'medio';}
    $('sala-entrada').value=codigo;$('sala-nome').value=arquivo.nome||'';
    $('sala-retomar').hidden=!credencial(arquivo.ultima)||Boolean(codigo&&codigo!==arquivo.ultima);
    mostrarModo(Boolean(codigo));if(!dialog.open)dialog.showModal();
  }
  function mostrar(dados) {
    if(!sessao || dados.codigo!==sessao.codigo || (estado && dados.revisao<=estado.revisao))return;
    estado=dados;aviso();
    if(dados.status==='jogando'){
      if(dialog.open)dialog.close();
      VilasEVelas.aplicarOnline(dados.jogo,dados.assento,dados.codigo);
      return;
    }
    $('salas-titulo').textContent='Sala de embarque';form.hidden=true;espera.hidden=false;
    $('sala-codigo').textContent=dados.codigo;$('sala-link').value=endereco(dados.codigo).href;
    $('sala-jogadores').replaceChildren(...dados.jogadores.map((j,i)=>{
      const li=document.createElement('li');li.textContent=j.nome+(i===0?' · anfitrião':'')+(i===dados.assento?' · você':'');return li;
    }));
    $('sala-iniciar').hidden=!dados.anfitriao;
    $('sala-iniciar').disabled=dados.jogadores.length<2;
    $('sala-aviso').textContent=dados.anfitriao?
      (dados.jogadores.length<2?'Convide pelo menos mais uma pessoa para começar.':'Você pode começar ou aguardar até quatro jogadores.'):
      'Aguardando o anfitrião começar.';
    if(!dialog.open)dialog.showModal();
  }
  function agendar(atraso=1800){
    clearTimeout(timer);
    if(sessao)timer=setTimeout(atualizar,document.hidden?Math.max(atraso,7000):atraso);
  }
  async function atualizar() {
    const atual=sessao,g=geracao;
    if(!atual||enviando){agendar();return;}
    try {
      const dados=await requisitar('/'+atual.codigo+(estado?'?desde='+estado.revisao:''),undefined,atual.token);
      if(g!==geracao)return;
      if(dados)mostrar(dados);
      if($('sala-conexao').textContent.startsWith('Reconectando'))aviso();
    } catch(e) {
      if(g!==geracao)return;
      if(e.status===401||e.status===404){
        try {localStorage.removeItem(chave+':'+atual.codigo);} catch {}
        delete arquivo.salas[atual.codigo];persistir();
        if(estado?.status==='jogando')VilasEVelas.voltarAoInicio?.();
        sairDaMesa();mostrarEntrada();aviso(e.message);return;
      }
      aviso('Reconectando à sala…');
    } finally {if(g===geracao)agendar();}
  }
  function sairDaMesa(){
    geracao++;clearTimeout(timer);sessao=null;estado=null;enviando=false;
    if(dialog.open)dialog.close();
    if(!estatico)history.replaceState(null,'',endereco());
    aviso();
  }
  function conectar(codigo,token,dados){
    geracao++;clearTimeout(timer);sessao={codigo,token};estado=null;
    guardarAssento(codigo,token);
    history.replaceState(null,'',endereco(codigo));
    if(dados)mostrar(dados);agendar(dados?1200:0);
  }
  function retomar(codigo){
    mostrarEntrada(codigo);aviso('Entrando na sala…');conectar(codigo,credencial(codigo));
  }
  async function enviarAcao(acao) {
    if(!sessao||!estado||enviando)throw new Error('Aguarde a confirmação da jogada.');
    const s=sessao,g=geracao,body={revisao:estado.revisao,id:crypto.randomUUID(),acao};
    enviando=true;clearTimeout(timer);
    try {
      let dados;
      try{dados=await requisitar('/'+s.codigo+'/acao',body,s.token);}
      catch(e){if(e.status)throw e;dados=await requisitar('/'+s.codigo+'/acao',body,s.token);}
      if(g!==geracao)return false;mostrar(dados);return true;
    } catch(e){if(g===geracao)aviso(e.message);throw e;}
    finally {if(g===geracao){enviando=false;agendar(0);}}
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(enviando)return;
    const codigo=$('sala-entrada').value.trim().toUpperCase();
    if(entrar&&credencial(codigo)){retomar(codigo);return;}
    if(entrar&&!/^[A-Z2-9]{7}$/.test(codigo)){aviso('Confira as sete letras e números do convite.');return;}
    const g=geracao;enviando=true;$('sala-confirmar').disabled=true;aviso();
    try{
      const pedido=pedidoDeEntrada(entrar?codigo:'',nomeLocal(),entrar?'':$('sala-mapa').value);
      const dados=await requisitar(entrar?'/'+codigo+'/entrar':'',{nome:pedido.nome,
        ...(entrar?{}:{formato:pedido.formato}),chaveEntrada:pedido.chaveEntrada});
      if(arquivo.pendente===pedido)delete arquivo.pendente;
      guardarAssento(dados.codigo,dados.token);
      if(g!==geracao)return;conectar(dados.codigo,dados.token,dados);
    }catch(err){if(g===geracao)aviso(err.message);}
    finally{enviando=false;$('sala-confirmar').disabled=false;}
  });
  $('sala-iniciar').onclick=async()=>{
    if(enviando||!sessao)return;const g=geracao;
    enviando=true;$('sala-iniciar').disabled=true;
    try {const d=await requisitar('/'+sessao.codigo+'/iniciar',{revisao:estado.revisao},sessao.token);if(g===geracao)mostrar(d);}
    catch(e){if(g===geracao)aviso(e.message);}
    finally{if(g===geracao){enviando=false;$('sala-iniciar').disabled=estado?.jogadores.length<2;agendar(0);}}
  };
  $('sala-copiar').onclick=async()=>{
    try{await navigator.clipboard.writeText(endereco(sessao.codigo).href);aviso('Convite copiado.');}
    catch{$('sala-link').hidden=false;$('sala-link').focus();$('sala-link').select();aviso('Copie o link selecionado.');}
  };
  $('sala-modo-criar').onclick=()=>mostrarModo(false);
  $('sala-modo-entrar').onclick=()=>mostrarModo(true);
  $('sala-fechar').onclick=sairDaMesa;
  dialog.addEventListener('cancel',e=>{e.preventDefault();sairDaMesa();});
  $('jogar-online').onclick=()=>mostrarEntrada();
  $('sala-retomar').onclick=()=>retomar(arquivo.ultima);
  window.addEventListener('online',()=>agendar(0));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)agendar(0);});
  window.SalasOnline={enviarAcao,sairDaMesa};
  const parametros=new URL(location.href).searchParams,codigo=(parametros.get('sala')||'').toUpperCase();
  if(codigo||parametros.has('online')){
    if(!estatico&&credencial(codigo))retomar(codigo);else mostrarEntrada(codigo);
  }
})();

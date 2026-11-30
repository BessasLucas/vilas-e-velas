import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { atender } from '../online/salas.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const publicDir=path.join(root,'dist','client');
const dados=path.join(root,'.vivelas-local');
mkdirSync(dados,{recursive:true});
const sql=new DatabaseSync(path.join(dados,'salas.db'));
sql.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
sql.exec(readFileSync(new URL('../online/migrations/0001_salas.sql',import.meta.url),'utf8'));
class Consulta {
  constructor(query,args=[]){this.query=query;this.args=args;}
  bind(...args){return new Consulta(this.query,args);}
  first(){return sql.prepare(this.query).get(...this.args)??null;}
  run(){return {meta:{changes:sql.prepare(this.query).run(...this.args).changes}};}
}
const db={
  prepare(query){return new Consulta(query);},
  batch(queries){
    sql.exec('BEGIN IMMEDIATE');
    try{const results=queries.map(q=>q.run());sql.exec('COMMIT');return results;}
    catch(e){sql.exec('ROLLBACK');throw e;}
  }
};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const port=Number(process.env.PORT||8123);
http.createServer(async(req,res)=>{
  try {
    const u=new URL(req.url,'http://127.0.0.1:'+port);
    if(u.pathname.startsWith('/api/')){
      const opts={method:req.method,headers:req.headers};
      if(req.method!=='GET'&&req.method!=='HEAD'){opts.body=req;opts.duplex='half';}
      const reply=await atender(new Request(u,opts),db);
      res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));return;
    }
    const file=path.resolve(publicDir,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
    if(!file.startsWith(publicDir+path.sep)||!['GET','HEAD'].includes(req.method)){res.writeHead(404).end();return;}
    const bytes=await readFile(file);
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});
    res.end(req.method==='HEAD'?undefined:bytes);
  } catch(e){res.writeHead(e.code==='ENOENT'||e.code==='EISDIR'?404:500).end();}
}).listen(port,'127.0.0.1',()=>console.log('Vilas e Velas em http://127.0.0.1:'+port));

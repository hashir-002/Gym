import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createServer } from 'node:net';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import express from 'express';
import client from '../node_modules/socket.io/client-dist/socket.io.js';
import { createSocketServer } from '../src/realtime/socket.js';
import userRoutes from '../src/routes/userRoutes/counselingRoutes.js';
import expertRoutes from '../src/routes/expertRoutes/counselingRoutes.js';
import Conversation from '../src/models/Conversation.js';
import Message from '../src/models/Message.js';
import User from '../src/models/User.js';

test('private chat requests, duplicate retries and saved read positions', {
  skip: !process.env.MONGOD_BINARY && 'Set MONGOD_BINARY to a local mongod executable',
  timeout: 60000,
}, async t => {
  process.env.JWT_SECRET = 'local-chat-test';
  const portPicker = createServer().listen(0, '127.0.0.1');
  await once(portPicker, 'listening');
  const port = portPicker.address().port;
  await new Promise(resolve => portPicker.close(resolve));
  const dir = await mkdtemp(join(tmpdir(),'forcius-chat-'));
  const child = spawn(process.env.MONGOD_BINARY, [
    '--dbpath',dir,'--bind_ip','127.0.0.1','--port',String(port),'--logpath',join(dir,'mongod.log'),
  ], {windowsHide:true,stdio:'ignore'});
  const clients = [];
  let io;
  t.after(async () => {
    clients.forEach(c=>c.close());
    if (io) await io.close();
    await mongoose.disconnect();
    if (child.exitCode === null && child.pid) {
      const exit = once(child,'exit');
      child.kill();
      await exit;
    }
    if (dirname(dir) === tmpdir()) await rm(dir, {recursive:true, maxRetries:5});
  });
  await once(child,'spawn');
  await mongoose.connect('mongodb://127.0.0.1:'+port+'/chatTest',{serverSelectionTimeoutMS:15000});
  await Promise.all([Conversation.init(),Message.init(),User.init()]);
  const [member, expert, stranger] = await User.create([
    {name:'A',email:'a@example.test',role:'user'},
    {name:'B',email:'b@example.test',role:'expert'},
    {name:'C',email:'c@example.test',role:'user'},
  ]);
  const app=express().use(express.json()).use('/user',userRoutes).use('/expert',expertRoutes);
  const server=app.listen(0,'127.0.0.1');
  io=createSocketServer(server);
  app.set('io',io);
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  const token=u=>jwt.sign({sub:u.id},process.env.JWT_SECRET,{expiresIn:'1h'});
  async function connect(u) {
    const c=client(url,{auth:{token:token(u)},transports:['websocket'],reconnection:false,forceNew:true});
    clients.push(c);
    await once(c,'socket:ready');
    return c;
  }
  async function http(u,path,method='GET') {
    const response=await fetch(url+'/'+u.role+'/'+path,{method,headers:{Authorization:'Bearer '+token(u)}});
    assert.equal(response.status,200);
    return response.json();
  }
  const [a,b,other,second]=await Promise.all([member,expert,stranger,expert].map(connect));
  const emit=(c,event,data)=>c.timeout(4000).emitWithAck(event,data);
  const leaked=[];
  other.onAny(name=>leaked.push(name));
  assert.equal((await http(member,'get-experts'))[0].name,'B');
  assert.equal((await http(member,'get-conversations')).length,0);
  const request=once(b,'conversation:requested');
  const first=once(b,'message:new');
  const start={expert_id:expert.id,client_id:'first',message:'Hi'};
  const [sent,retried]=await Promise.all([emit(a,'message:send',start),emit(a,'message:send',start)]);
  assert.equal(sent.message._id,retried.message._id);
  const [thread]=await request;
  assert.equal(thread.peer.name,'A');
  const conversation_id=thread._id;
  const [message]=await first;
  assert.equal(message.sender,member.id);
  assert.equal(await Conversation.countDocuments(),1);
  assert.equal(await Message.countDocuments(),1);
  const read=(socket,msg)=>emit(socket,'conversation:read',{conversation_id,message_id:msg._id});
  assert((await read(other,message)).error);
  assert((await read(a,message)).error);
  const [row]=await http(expert,'get-conversations');
  assert.equal(row.peer.email,undefined);
  assert(row.last_incoming>row.read_through);
  const later=await emit(a,'message:send',{conversation_id,client_id:'two',message:'Next'});
  const otherDevice=once(second,'conversation:read');
  const receipt=await read(b,message);
  assert.equal((await otherDevice)[0].read_through,receipt.read_through);
  const [stillNew]=await http(expert,'get-conversations');
  assert(stillNew.last_incoming>stillNew.read_through);
  await read(b,later.message);
  await read(b,message);
  const [seen]=await http(expert,'get-conversations');
  assert.equal(seen.last_incoming,seen.read_through);
  const accepted=once(a,'conversation:approved');
  await http(expert,'approve-requests/'+conversation_id,'PATCH');
  assert.equal((await accepted)[0].status,'approved');
  a.close();
  await emit(b,'message:send',{conversation_id,client_id:'three',message:'Reply'});
  const [offline]=await http(member,'get-conversations');
  assert.equal(offline.peer.name,'B');
  assert.equal(offline.last_message.sender,expert.id);
  assert(offline.last_incoming>offline.read_through);
  assert.equal((await http(member,'get-messages/'+conversation_id)).length,3);
  assert.deepEqual(leaked,[]);
});

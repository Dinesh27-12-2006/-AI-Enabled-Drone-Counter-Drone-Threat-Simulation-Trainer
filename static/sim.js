const cv=document.getElementById('map'),ctx=cv.getContext('2d'),C=300,SITE=22,ZONE=80;
const $=i=>document.getElementById(i);
let drones=[],simId=null,timer=null,tick=null,seen=new Set(),ids=0;
const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const rnd=(a,b)=>a+Math.random()*(b-a);
function make(kind){ // kind: normal | hostile | unknown
  const a=rnd(0,6.283),x=C+Math.cos(a)*330,y=C+Math.sin(a)*330;let tx,ty,sp,alt=rnd(60,120),ident=true;
  if(kind==='normal'){const o=a+3.14+(Math.random()<.5?1:-1)*rnd(.65,.95);tx=C+Math.cos(o)*330;ty=C+Math.sin(o)*330;sp=rnd(18,32)}
  else if(kind==='unknown'){const o=a+3.14+rnd(.3,.45);tx=C+Math.cos(o)*330;ty=C+Math.sin(o)*330;sp=rnd(34,46);alt=rnd(55,95);ident=false}
  else{tx=C+rnd(-20,20);ty=C+rnd(-20,20);sp=rnd(55,75);alt=rnd(20,45);ident=false}
  const m=Math.hypot(tx-x,ty-y);
  return{id:'D'+(++ids),x,y,vx:(tx-x)/m*sp,vy:(ty-y)/m*sp,sp,alt,ident,kind,risk:0,cat:'Normal'}
}
function spawnSet(s){const k={normal:['normal','normal','normal','normal'],unknown:['normal','normal','normal','unknown'],intrusion:['normal','normal','hostile','hostile']}[s];return k.map(make)}
function feat(d){const dx=d.x-C,dy=d.y-C,dist=Math.hypot(dx,dy),denom=dist*d.sp;
  return{id:d.id,speed:d.sp,alt:d.alt,dist:dist,closing:denom>0?Math.max(0,Math.min(1,-(d.vx*dx+d.vy*dy)/denom)):0,restricted:dist<ZONE,ident:d.ident}}
function step(dt){drones.forEach((d,i)=>{d.x+=d.vx*dt;d.y+=d.vy*dt;
  if(Math.hypot(d.x-C,d.y-C)>360)drones[i]=make(d.kind)})}
async function classify(){
  const r=await(await fetch('/api/classify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sim_id:simId,drones:drones.map(feat)})})).json();
  r.forEach(x=>{const d=drones.find(q=>q.id===x.id);if(!d)return;d.risk=x.risk;d.cat=x.category;
    const key=x.id+x.category;if(x.category!=='Normal'&&!seen.has(key)){seen.add(key);
      const li=document.createElement('li');li.textContent=new Date().toLocaleTimeString()+' - '+x.id+' is '+x.category+' risk ('+Math.round(x.risk*100)+'%)';$('feed').prepend(li)}});
  $('rows').innerHTML=drones.map(d=>{const f=feat(d);return'<tr><td>'+d.id+'</td><td>'+Math.round(d.sp)+' m/s</td><td>'+Math.round(f.dist)+' m</td><td>'+(d.ident?'Yes':'No')+'</td><td><span class="tag '+d.cat+'">'+d.cat+' '+Math.round(d.risk*100)+'%</span></td></tr>'}).join('')
}
function draw(){const ink=css('--ink'),mute=css('--mute'),soft=css('--soft'),line=css('--line');
  ctx.clearRect(0,0,600,600);ctx.lineWidth=1;ctx.strokeStyle=line;
  [100,200,300].forEach(r=>{ctx.beginPath();ctx.arc(C,C,r,0,6.283);ctx.stroke()});
  ctx.setLineDash([6,5]);ctx.strokeStyle=ink;ctx.beginPath();ctx.arc(C,C,ZONE,0,6.283);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle=ink;ctx.beginPath();ctx.arc(C,C,SITE,0,6.283);ctx.fill();
  ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.fillStyle=mute;ctx.fillText('Restricted zone',C,C-ZONE-6);
  drones.forEach(d=>{const x=d.x,y=d.y;ctx.lineWidth=2;ctx.strokeStyle=ink;
    ctx.fillStyle=d.cat==='High'?ink:d.cat==='Medium'?mute:'rgba(0,0,0,0)';
    ctx.beginPath();ctx.moveTo(x,y-9);ctx.lineTo(x+9,y);ctx.lineTo(x,y+9);ctx.lineTo(x-9,y);ctx.closePath();ctx.fill();ctx.stroke();
    if(d.cat==='High'){ctx.beginPath();ctx.arc(x,y,16,0,6.283);ctx.stroke()}
    ctx.fillStyle=ink;ctx.textAlign='left';ctx.fillText(d.id,x+13,y-10)})}
$('start').onclick=async()=>{
  const s=$('scn').value;simId=(await(await fetch('/api/sim/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scenario:s})})).json()).sim_id;
  ids=0;drones=spawnSet(s);seen=new Set();$('feed').innerHTML='';
  $('start').disabled=true;$('scn').disabled=true;$('stop').disabled=false;$('msg').textContent='Simulation running.';
  let last=performance.now();timer=setInterval(()=>{const n=performance.now();step((n-last)/1000);last=n;draw()},50);
  classify();tick=setInterval(classify,1000)};
$('stop').onclick=async()=>{clearInterval(timer);clearInterval(tick);
  await fetch('/api/sim/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sim_id:simId,drones:ids})});
  $('start').disabled=false;$('scn').disabled=false;$('stop').disabled=true;$('msg').textContent='Saved. See Alerts and Report.'};
draw();

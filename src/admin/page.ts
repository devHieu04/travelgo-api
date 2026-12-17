export const page = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TravelGo · Vận hành</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f7fa;color:#123331;font:15px/1.55 system-ui}header{background:#073e3c;color:white;padding:22px 6vw;display:flex;align-items:center;justify-content:space-between}header strong{font-size:25px;letter-spacing:-1px}main{max-width:1120px;margin:32px auto;padding:0 18px}
section,article,aside{padding:20px;border-radius:18px;background:white;margin:10px 0;border:1px solid #dde9eb}section{max-width:450px;margin:10vh auto;padding:32px}
input,select,button{font:inherit;padding:10px 14px;border-radius:10px;border:1px solid #ccdede;margin:4px}
input:not([type=checkbox]),select{width:100%;margin:6px 0 12px}button{background:#e5f2f0;border-color:transparent;color:#076458;cursor:pointer;font-weight:600}
button:hover,button.active{background:#00796a;color:#fff}
article,nav,#stats{display:flex;flex-wrap:wrap;align-items:center;gap:6px}article span{flex:1;min-width:200px;overflow-wrap:anywhere;white-space:pre-line}aside{flex:1;min-width:142px}b{display:block;font-size:24px}small{color:#537373}
dialog{border:none;border-radius:20px;padding:24px;width:min(520px,93vw);max-height:90vh}dialog::backdrop{background:#07232380}h1{font-size:24px;margin:4px 0 14px}#error,#formError{color:#a12d23}#error{position:sticky;top:0;background:#fff}button:disabled{opacity:.55}pre{white-space:pre-wrap;overflow-wrap:anywhere}
</style><header><strong>TravelGo</strong>Vận hành<button id="exit" hidden>Đăng xuất</button></header>
<main><p id="error" role="alert"></p><section id="login"><h1>Quản trị TravelGo</h1><label>Khóa quản trị hoặc phiên vận hành<input type="password" id="key" autocomplete="off"></label><button id="enter" class="active">Mở bảng điều khiển</button></section>
<div hidden id="board"><div id="stats"></div><nav></nav><p id="info"></p><input id="filter" type="search" placeholder="Tìm trong danh sách" aria-label="Tìm kiếm"><div id="list"></div></div></main>
<dialog><h1>Thông tin địa điểm</h1><form id="edit"></form><p id="formError" role="alert"></p><button id="save" class="active">Lưu địa điểm</button><button id="cancel">Hủy</button></dialog>
<script src="/admin/ui.js"></script></html>`;
export const script = `
const $=id=>document.getElementById(id),modal=document.querySelector('dialog'),nav=document.querySelector('nav');
let key='',data,tab='places',editing,epoch=0;
const tabs={places:'Địa điểm',reports:'Báo sai',users:'Người dùng',funds:'Sổ quỹ',settlements:'Trả nợ',audit:'Kiểm toán'};
function node(parent,type,text){const el=document.createElement(type);el.textContent=text;parent.append(el);return el}
function button(parent,title,fn){const b=node(parent,'button',title);b.type='button';b.onclick=fn;return b}
function exit(){epoch++;key='';data=null;editing=null;modal.close();$('edit').replaceChildren();$('board').hidden=true;$('login').hidden=false;$('exit').hidden=true;$('list').replaceChildren();$('stats').replaceChildren();$('info').textContent='';$('filter').value='';$('key').value=''}
async function run(path='',body){
 const seq=++epoch;
 $('error').textContent='';$('formError').textContent='';
 const buttons=document.querySelectorAll('button:not(#exit)');buttons.forEach(b=>b.disabled=true);
 try{
 const response=await fetch('/admin/api'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store',redirect:'error'});
 if(seq!==epoch)return;
 if(!response.ok){if(response.status===401)exit();throw Error(response.status===401?'Kiểm tra lại thông tin đăng nhập.':'Không thực hiện được. Kiểm tra dữ liệu và quyền.')}
 if(body){modal.close();return await run()}
 const next=await response.json();if(seq!==epoch)return;
 data=next;$('login').hidden=true;$('board').hidden=false;$('exit').hidden=false;render()
 }catch(e){$(modal.open?'formError':'error').textContent=e.message}
 finally{buttons.forEach(b=>b.disabled=false)}
}
$('enter').onclick=()=>{key=$('key').value.trim();$('key').value='';run()};
$('key').onkeydown=e=>{if(e.key==='Enter')$('enter').click()};
$('exit').onclick=exit;window.onpagehide=exit;
$('filter').oninput=render;
function render(){
 const list=$('list');list.replaceChildren();nav.replaceChildren();$('stats').replaceChildren();
 for(const [name,value] of [['Chuyến đi',data.trips],['Địa điểm',data.places.length],['Cần xử lý',data.reports.length],['Người dùng',data.users.length]]){
 const box=node($('stats'),'aside',name);node(box,'b',value)}
 $('info').textContent=data.actor+' · OTP '+data.channel+' · SePay Sandbox '+(data.sandbox?'bật':'tắt')+' · Sổ tài chính và kiểm toán hiển thị 100 mục mới nhất';
 for(const [id,title] of Object.entries(tabs))button(nav,title,()=>{tab=id;$('filter').value='';render()}).className=tab===id?'active':'';
 button(nav,'Tải lại',()=>run());
 if(tab==='places')button(list,'+ Thêm địa điểm',()=>edit({}));
 const rows=data[tab].filter(r=>JSON.stringify(r).toLocaleLowerCase().includes($('filter').value.toLocaleLowerCase()));
 if(!rows.length)node(list,'article','Chưa có dữ liệu phù hợp.');
 for(const r of rows){
 const row=node(list,'article',''),desc=node(row,'span','');
 if(tab==='places'){
 desc.textContent=r.name+' · '+(r.address||'')+' · '+(r.dataVerifiedAt?'Đã xác minh':'Chưa xác minh');
 button(row,'Chỉnh sửa',()=>edit(r))
 }else if(tab==='reports'){
 const place=data.places.find(p=>p.id===r.placeId);
 desc.textContent=(place?.name||r.placeId)+' · '+r.reason;
 if(place)button(row,'Xem địa điểm',()=>edit(place));
 button(row,'Đã xử lý',()=>run('/reports/'+r.id+'/resolve',{}))
 }else if(tab==='users'){
 desc.textContent=r.displayName+' · '+r.role+' · '+(r.disabledAt?'Tạm khóa':'Hoạt động')+' · '+r.id.slice(0,8);
 const change=(role,disabled)=>{if(confirm('Cập nhật quyền của '+r.displayName+'?'))run('/users/'+r.id,{role,disabled})};
 if(data.actor==='admin'){
 button(row,r.role==='admin'?'Thu hồi quyền':'Cấp quyền vận hành',()=>change(r.role==='admin'?'user':'admin',!!r.disabledAt));
 button(row,r.disabledAt?'Mở khóa':'Khóa',()=>change(r.role,!r.disabledAt))}
 }else if(tab==='audit'){desc.textContent=r.actor+' · '+r.action+' · '+new Date(r.createdAt).toLocaleString('vi-VN');const d=node(desc,'details','');node(d,'summary',r.target);node(d,'pre',JSON.stringify(r.changes,null,2))}
 else{desc.textContent=(r.action||'Trả nợ')+' · '+r.amount.toLocaleString('vi-VN')+' đ · '+new Date(r.createdAt||r.settledAt).toLocaleString('vi-VN')+' · Chuyến '+r.tripId+(r.deletedAt?' · Hoàn tác':'')}
 }
}
const fields={name:'Tên',destinationId:'Điểm đến',kind:'Loại',address:'Địa chỉ',description:'Mô tả',sourceUrl:'Nguồn HTTPS',latitude:'Vĩ độ',longitude:'Kinh độ',priceMin:'Giá từ',priceMax:'Giá đến',rating:'Đánh giá từ nguồn (0–5)',verified:'Tôi đã kiểm tra lại nguồn và nội dung'};
function edit(record){
 editing=record.id;$('edit').replaceChildren();$('formError').textContent='';
 for(const [id,name] of Object.entries(fields)){
 const label=node($('edit'),'label',name);
 const choices=id==='destinationId'?data.destinations.map(d=>[d.id,d.name]):id==='kind'?[['restaurant','Ăn uống'],['attraction','Tham quan'],['cafe','Cà phê'],['lodging','Lưu trú'],['other','Khác']]:null;
 const input=node(label,choices?'select':'input','');input.name=id;
 if(choices)for(const [v,n] of choices)node(input,'option',n).value=v;
 if(id==='verified')input.type='checkbox';
 else{if(record[id]!=null)input.value=record[id];input.required=!['rating','description','priceMin','priceMax'].includes(id)}
 }
 modal.showModal()
}
$('cancel').onclick=()=>modal.close();
$('save').onclick=()=>{
 if(!$('edit').reportValidity())return;
 const body=Object.fromEntries(new FormData($('edit')));body.id=editing;body.verified=!!body.verified;
 for(const id of ['latitude','longitude','priceMin','priceMax','rating']){
 if(body[id]&&!Number.isFinite(Number(body[id]))){$('formError').textContent='Kiểm tra '+fields[id];return}
 body[id]=body[id]?Number(body[id]):null}
 run('/places',body)
};
`;

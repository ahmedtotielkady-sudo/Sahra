import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Users, Send, ShieldCheck, UserPlus, UserMinus, Lock } from 'lucide-react'
import { auth } from '../lib/auth'
import { db } from '../lib/db'
import { useAuthUser } from '../hooks/useApp'

export default function Family() {
  const user = useAuthUser()
  const navigate = useNavigate()
  const appOwner = auth.isAppOwner()
  const [families,setFamilies]=useState([])
  const [family,setFamily]=useState(null)
  const [messages,setMessages]=useState([])
  const [name,setName]=useState('')
  const [photo,setPhoto]=useState('')
  const [target,setTarget]=useState('')
  const [body,setBody]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  async function load(){
    const rows=await db.selectShared('families',{}, {order:'-createdAt',limit:200})
    setFamilies(rows||[])
    if(family) setFamily((rows||[]).find(x=>x.id===family.id)||null)
  }
  useEffect(()=>{load().catch(e=>setNotice(e.message))},[])
  useEffect(()=>{
    if(!family){setMessages([]);return}
    let alive=true
    const refresh=()=>db.selectShared('family_messages',{familyId:family.id},{order:'createdAt',limit:250}).then(r=>{if(alive)setMessages(r||[])}).catch(()=>{})
    refresh()
    const timer=setInterval(refresh,3000)
    return ()=>{alive=false;clearInterval(timer)}
  },[family?.id])
  const role=family?(appOwner?'app_owner':family.ownerId===user?.id?'owner':(family.moderatorIds||[]).includes(user?.id)?'moderator':(family.memberIds||[]).includes(user?.id)?'member':''):''
  const owner=role==='owner'||role==='app_owner'
  const manager=owner||role==='moderator'
  async function create(){
    if(!name.trim())return
    setBusy(true)
    try{const row=await db.insertShared('families',{name:name.trim(),photoUrl:photo.trim(),ownerId:user.id,ownerName:user.displayName||'مالك الأسرة',memberIds:[user.id],moderatorIds:[],closed:false});setName('');setPhoto('');await load();setFamily(row);setNotice('تم إنشاء الأسرة')}
    catch(e){setNotice(e.message||'تعذر إنشاء الأسرة')}finally{setBusy(false)}
  }
  async function member(action){
    const id=target.trim()
    if(!id||!family||id===family.ownerId)return
    const members=[...new Set(family.memberIds||[])]
    const mods=[...new Set(family.moderatorIds||[])]
    if(action==='add'){if(!members.includes(id))members.push(id)}
    else{if(!members.includes(id)){setNotice('المستخدم ليس عضوًا');return}if(mods.includes(id)){setNotice('ألغِ إشراف العضو أولًا');return}members.splice(members.indexOf(id),1)}
    setBusy(true)
    try{const row=await db.updateShared('families',family.id,{memberIds:members});setFamily(row);setTarget('');await load();setNotice(action==='add'?'تمت إضافة العضو':'تم طرد العضو')}
    catch(e){setNotice(e.message||'تعذر تعديل الأعضاء')}finally{setBusy(false)}
  }
  async function moderator(action){
    const id=target.trim()
    if(!id||!owner)return
    const mods=[...new Set(family.moderatorIds||[])]
    const members=family.memberIds||[]
    if(action==='add'){
      if(!members.includes(id)){setNotice('أضف المستخدم للأسرة أولًا');return}
      if(mods.length>=5){setNotice('الحد الأقصى خمسة مشرفين');return}
      if(!mods.includes(id))mods.push(id)
    }else{
      if(!mods.includes(id)){setNotice('المستخدم ليس مشرفًا');return}
      mods.splice(mods.indexOf(id),1)
    }
    setBusy(true)
    try{const row=await db.updateShared('families',family.id,{moderatorIds:mods});setFamily(row);setTarget('');await load();setNotice(action==='add'?'تم تعيين المشرف':'تم إلغاء صلاحية المشرف')}
    catch(e){setNotice(e.message||'تعذر تعديل المشرفين')}finally{setBusy(false)}
  }
  async function send(){
    if(!body.trim()||!role||family.closed)return
    try{await db.insertShared('family_messages',{familyId:family.id,userId:user.id,userName:user.displayName||'عضو',body:body.trim(),kind:'text'});setBody('');const rows=await db.selectShared('family_messages',{familyId:family.id},{order:'createdAt',limit:250});setMessages(rows||[])}
    catch(e){setNotice(e.message||'تعذر إرسال الرسالة')}
  }
  async function toggleClosed(){
    if(!owner)return
    const row=await db.updateShared('families',family.id,{closed:!family.closed})
    setFamily(row);await load();setNotice(row.closed?'تم إغلاق الأسرة':'تم فتح الأسرة')
  }
  return <main className="flex-1 min-h-0 overflow-y-auto px-4 pt-4 pb-28"><div className="max-w-2xl mx-auto">
    <button onClick={()=>navigate('/profile')} className="flex items-center gap-2 text-white/60 mb-4"><ArrowRight size={18}/> رجوع</button>
    <header className="rounded-3xl glass p-4 mb-4 flex items-center gap-3"><Users className="text-amber-300" size={28}/><div><h1 className="font-display text-xl">الأسرة</h1><p className="text-xs text-white/45">دردشة جماعية وصلاحيات منظمة</p></div></header>
    {!family?<><section className="rounded-3xl glass p-4 mb-4"><h2 className="font-bold mb-3">إنشاء أسرة</h2><input className="field w-full mb-2" value={name} onChange={e=>setName(e.target.value)} placeholder="اسم الأسرة"/><input className="field w-full mb-3" value={photo} onChange={e=>setPhoto(e.target.value)} placeholder="رابط صورة الأسرة (اختياري)"/><button disabled={busy||!name.trim()} onClick={create} className="btn-primary w-full py-3">إنشاء الأسرة</button></section>
    <div className="space-y-2">{families.filter(f=>appOwner||f.ownerId===user?.id||(f.memberIds||[]).includes(user?.id)).map(f=><button key={f.id} onClick={()=>setFamily(f)} className="w-full rounded-2xl glass p-4 flex items-center gap-3 text-right">{f.photoUrl?<img src={f.photoUrl} className="w-12 h-12 rounded-xl object-cover"/>:<Users/>}<span className="flex-1"><b>{f.name}</b><small className="block text-white/45">{(f.memberIds||[]).length} أعضاء</small></span></button>)}</div></>
    :<><section className="rounded-3xl glass p-4 mb-3 flex items-center gap-3">{family.photoUrl?<img src={family.photoUrl} className="w-14 h-14 rounded-xl object-cover"/>:<Users size={26}/>}<div className="flex-1"><h2 className="font-bold">{family.name}</h2><p className="text-xs text-white/45">{role==='app_owner'?'مالك التطبيق':role==='owner'?'مالك الأسرة':role==='moderator'?'مشرف':'عضو'} · {(family.moderatorIds||[]).length}/5 مشرفين</p></div><button onClick={()=>setFamily(null)} className="text-xs text-violet-200">رجوع للقائمة</button></section>
    {!role?<p className="rounded-xl bg-rose-500/10 p-3">أنت لست عضوًا في هذه الأسرة.</p>:<>
    <section className="rounded-2xl glass p-3 mb-3"><b className="text-sm">قائمة الأعضاء</b><p className="text-xs text-white/55 mt-2">المالك: {family.ownerName}</p><p className="text-xs text-white/55 mt-1">المشرفون: {(family.moderatorIds||[]).join('، ')||'لا يوجد'}</p><p className="text-xs text-white/55 mt-1">الأعضاء: {(family.memberIds||[]).join('، ')}</p></section>
    {manager&&<section className="rounded-2xl glass p-3 mb-3"><input className="field w-full mb-2" value={target} onChange={e=>setTarget(e.target.value)} placeholder="ID المستخدم"/><div className="grid grid-cols-2 gap-2"><button disabled={busy||!target.trim()} onClick={()=>member('add')} className="btn-primary py-2"><UserPlus size={15} className="inline"/> إضافة عضو</button><button disabled={busy||!target.trim()} onClick={()=>member('remove')} className="btn-ghost py-2"><UserMinus size={15} className="inline"/> طرد عضو</button></div>{owner&&<div className="grid grid-cols-2 gap-2 mt-2"><button disabled={busy||!target.trim()} onClick={()=>moderator('add')} className="btn-gold py-2"><ShieldCheck size={15} className="inline"/> تعيين مشرف</button><button disabled={busy||!target.trim()} onClick={()=>moderator('remove')} className="btn-ghost py-2">إلغاء الإشراف</button></div>}</section>}
    {owner&&<button onClick={toggleClosed} className="btn-ghost w-full py-2 mb-3"><Lock size={15} className="inline"/> {family.closed?'فتح الأسرة':'إغلاق الأسرة'}</button>}
    <section className="rounded-2xl glass p-3"><h3 className="font-bold mb-3">دردشة الأسرة</h3><div className="max-h-72 overflow-y-auto space-y-2 mb-3">{messages.map(m=><article key={m.id} className="rounded-xl bg-white/5 p-2"><p className="text-[10px] text-amber-200">{m.userName}</p><p className="text-sm break-words">{m.body}</p></article>)}</div>{!family.closed?<div className="flex gap-2"><input className="field flex-1 min-w-0" value={body} onChange={e=>setBody(e.target.value)} onKeyDown={e=>e.key==='Enter'&&send()} placeholder="اكتب رسالة"/><button onClick={send} disabled={!body.trim()} className="btn-primary px-4"><Send size={17}/></button></div>:<p className="text-xs text-rose-200">الأسرة مغلقة</p>}</section></>}
    </>}
    {notice&&<p className="mt-3 rounded-xl bg-violet-500/15 p-3 text-xs">{notice}</p>}
    <p className="text-[10px] text-white/35 mt-4">تنبيه: النسخة الحالية محلية على هذا الجهاز؛ التزامن بين الأجهزة والصور في الدردشة يحتاجان خادمًا مشتركًا.</p>
  </div></main>
}
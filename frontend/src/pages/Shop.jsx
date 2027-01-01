import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sparkles, Gift, Crown, Zap, ShoppingBag, Check, Coins } from 'lucide-react'
import { db } from '../lib/db'
import { useLiveShared } from '../lib/useLive'
import { useAuthUser, useWallet, fmt } from '../hooks/useApp'

const CATEGORIES = [{id:'all',label:'الكل',icon:ShoppingBag},{id:'gifts',label:'الهدايا',icon:Gift},{id:'frames',label:'إطارات الصور',icon:Crown},{id:'titles',label:'الألقاب والشارات',icon:Sparkles},{id:'entrances',label:'مؤثرات الدخول',icon:Zap}]
const DEMO_ITEMS = [
{id:'demo_gift_rose',name:'وردة سهرة',emoji:'🌹',price:120,category:'gifts',description:'هدية لطيفة للأصدقاء',duration:'permanent'},
{id:'demo_gift_crown',name:'تاج المحبة',emoji:'👑',price:650,category:'gifts',description:'هدية مميزة في الغرفة',duration:'permanent'},
{id:'demo_frame_gold',name:'الإطار الذهبي',emoji:'🟡',price:900,category:'frames',description:'إطار ذهبي لصورتك الشخصية',duration:'30d'},
{id:'demo_frame_violet',name:'هالة بنفسجية',emoji:'💜',price:700,category:'frames',description:'لمسة بنفسجية حول صورتك',duration:'7d'},
{id:'demo_title_king',name:'لقب الأسطورة',emoji:'🏆',price:1500,category:'titles',description:'لقب مميز بجوار اسمك',duration:'30d'},
{id:'demo_badge_star',name:'شارة النجم',emoji:'⭐',price:450,category:'titles',description:'شارة تظهر في ملفك',duration:'permanent'},
{id:'demo_entry_fire',name:'دخول ناري',emoji:'🔥',price:1100,category:'entrances',description:'مؤثر دخول لافت',duration:'7d'},
{id:'demo_entry_lux',name:'دخول ملكي',emoji:'✨',price:1800,category:'entrances',description:'مؤثر دخول ذهبي',duration:'30d'}]
const SEED_KEY='sahra_local_v1:store_demo_seeded'
const durationText=v=>v==='permanent'?'دائم':v==='7d'?'7 أيام':'30 يومًا'
export default function Shop(){
 const navigate=useNavigate(),user=useAuthUser(),{balance}=useWallet()
 const {data:liveItems}=useLiveShared('store_items',{order:'createdAt',limit:null})
 const {data:inventory}=useLiveShared('store_inventory',{filters:{userId:user?.id||'__none__'},order:'-createdAt',limit:null})
 const [category,setCategory]=useState('all'),[notice,setNotice]=useState(''),[busyId,setBusyId]=useState('')
 const lock=useRef(false)
 useEffect(()=>{let alive=true;(async()=>{try{if(localStorage.getItem(SEED_KEY)==='yes')return;const existing=await db.selectShared('store_items',{}, {limit:null});if(!existing.length){for(const item of DEMO_ITEMS)await db.insertShared('store_items',{...item,active:true,demo:true,createdAt:new Date().toISOString()},item.id)}localStorage.setItem(SEED_KEY,'yes')}catch{if(alive)setNotice('تعذر تجهيز عناصر العرض التجريبية على هذا الجهاز.')}})();return()=>{alive=false}},[])
 const items=useMemo(()=>(liveItems||[]).filter(item=>item.active!==false),[liveItems])
 const visible=category==='all'?items:items.filter(item=>item.category===category)
 const ownedIds=new Set((inventory||[]).filter(row=>!row.expiresAt||Date.parse(row.expiresAt)>Date.now()).map(row=>row.itemId))
 async function buy(item){
  if(lock.current||busyId)return
  if(ownedIds.has(item.id)&&item.duration==='permanent'){setNotice('العنصر موجود بالفعل في مقتنياتك.');return}
  if(balance<Number(item.price||0)){setNotice('رصيدك غير كافٍ لشراء هذا العنصر.');return}
  lock.current=true;setBusyId(item.id);setNotice('')
  try{const now=new Date(),expiresAt=item.duration==='permanent'?null:new Date(now.getTime()+(item.duration==='7d'?7:30)*86400000).toISOString()
   const result=await db.batch([
    {action:'insert',collection:'wallet',data:{userId:user.id,amount:-Number(item.price||0),kind:'store_purchase',note:'شراء من متجر سهرة: '+item.name,createdAt:now.toISOString()}},
    {action:'insert',collection:'store_inventory',data:{userId:user.id,itemId:item.id,itemName:item.name,emoji:item.emoji,category:item.category,duration:item.duration,purchasedAt:now.toISOString(),expiresAt}}
   ])
   if(result?.results?.some(row=>!row.ok))throw new Error('تعذر إتمام الشراء.')
   setNotice('تم الشراء وإضافة العنصر إلى مقتنياتك.')
  }catch(error){setNotice(error?.message||'تعذر إتمام الشراء.')}finally{lock.current=false;setBusyId('')}
 }
 return <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+0.9rem)] pb-28 md:pb-10"><div className="mx-auto w-full max-w-5xl">
 <header className="mb-5 flex items-center justify-between gap-3"><div><p className="text-xs text-amber-200">عالم سهرة</p><h1 className="font-display text-2xl md:text-3xl">متجر سهرة</h1><p className="mt-1 text-xs text-white/40">اختار لمستك الخاصة داخل سهرة</p></div><button onClick={()=>navigate('/wallet')} className="rounded-2xl border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-xs text-amber-100"><Coins size={14} className="inline ml-1"/> {fmt(balance)}</button></header>
 <div className="mb-4 rounded-3xl border border-violet-300/15 bg-gradient-to-bl from-violet-600/25 via-fuchsia-600/10 to-amber-400/10 p-4"><div className="flex items-center gap-2"><Sparkles className="text-amber-200" size={19}/><b>تميّز في كل ظهور</b></div><p className="mt-1 text-xs leading-6 text-white/55">الهدايا والإطارات والألقاب ومؤثرات الدخول — بأسعار تجريبية قابلة للتعديل من لوحة المالك.</p></div>
 <div className="mb-4 flex gap-2 overflow-x-auto pb-1">{CATEGORIES.map(({id,label,icon:Icon})=><button key={id} onClick={()=>setCategory(id)} className={'flex shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-xs '+(category===id?'border-violet-300/40 bg-violet-500/20 text-violet-100':'border-white/10 bg-white/[.04] text-white/50')}><Icon size={14}/>{label}</button>)}</div>
 {notice&&<p className="mb-3 rounded-xl border border-amber-300/20 bg-amber-300/10 p-3 text-xs text-amber-100">{notice}</p>}
 <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">{visible.map(item=><article key={item.id} className="overflow-hidden rounded-3xl border border-white/10 bg-white/[.045] p-3"><div className="mb-3 grid aspect-square place-items-center rounded-2xl bg-gradient-to-br from-violet-500/20 via-fuchsia-500/10 to-amber-400/10 text-5xl">{item.emoji||'✨'}</div><h2 className="truncate text-sm font-bold">{item.name}</h2><p className="mt-1 min-h-9 text-[10px] leading-5 text-white/40">{item.description||'عنصر مميز من متجر سهرة'}</p><div className="mt-2 flex items-center justify-between gap-1"><b className="text-xs text-amber-200">{fmt(item.price)} عملة</b><span className="text-[9px] text-white/35">{durationText(item.duration)}</span></div><button disabled={busyId===item.id||(ownedIds.has(item.id)&&item.duration==='permanent')} onClick={()=>buy(item)} className="btn-primary mt-3 w-full py-2 text-xs">{busyId===item.id?'جارٍ الشراء…':ownedIds.has(item.id)&&item.duration==='permanent'?'في مقتنياتك':'شراء'}</button></article>)}</div>
 {!visible.length&&<p className="py-10 text-center text-sm text-white/40">لا توجد عناصر في هذا القسم حاليًا.</p>}
 <section className="mt-7"><h2 className="mb-3 font-display text-lg">مقتنياتي</h2><div className="space-y-2">{(inventory||[]).filter(row=>!row.expiresAt||Date.parse(row.expiresAt)>Date.now()).map(row=><article key={row.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[.04] p-3"><span className="text-2xl">{row.emoji||'✨'}</span><div className="min-w-0 flex-1"><b className="text-sm">{row.itemName}</b><p className="text-[10px] text-white/40">{row.expiresAt?'ينتهي: '+new Date(row.expiresAt).toLocaleDateString('ar-EG'):'عنصر دائم'}</p></div><Check size={16} className="text-emerald-300"/></article>)}{!(inventory||[]).length&&<p className="rounded-2xl border border-white/5 p-4 text-xs text-white/35">لم تشترِ أي عناصر بعد.</p>}</div></section>
 <p className="mt-5 text-center text-[10px] text-white/25">الأسعار والعناصر الحالية تجريبية ومحفوظة محليًا على هذا الجهاز.</p></div></div>
}

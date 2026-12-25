import React,{useEffect,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {AnimatePresence,motion} from 'framer-motion';
import {ArrowLeft,ArrowRight,ShieldCheck,UserRound,Mail,MapPin,Layers3,ChevronDown,AlertCircle,LoaderCircle,Landmark,CheckCircle2} from 'lucide-react';
import {useAuth} from '../../context/AuthContext.jsx';
import {Brand} from '../../components/redesign/Brand.jsx';
import {DigiLockerModal} from '../../components/auth/DigiLockerModal.jsx';
const entrance={hidden:{opacity:0,y:20},visible:{opacity:1,y:0,transition:{duration:.5,ease:[.22,1,.36,1]}}};
const DEMO=[{name:'Rajesh Kumar',role:'Property owner',identifier:'rajesh@demo.local'},{name:'Sunita Kumar',role:'Nominee',identifier:'sunita@demo.local'},{name:'Ritu Bansal',role:'Buyer',identifier:'ritu@demo.local'}];
export function CitizenAuth(){
  const {loginCitizen,loginDigiLocker,user,isCitizen}=useAuth();const nav=useNavigate(),location=useLocation();
  const [method,setMethod]=useState('email'),[identifier,setIdentifier]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[showDemo,setShowDemo]=useState(false),[digiOpen,setDigiOpen]=useState(false);
  const requested=location.state?.from?.pathname;
  const destination=requested?.startsWith('/citizen/')&&!requested.includes('/login')?requested:'/citizen/dashboard';
  useEffect(()=>{if(user&&isCitizen)nav(destination,{replace:true})},[user,isCitizen,destination,nav]);
  async function submit(e){
    e.preventDefault();setBusy(true);setError('');
    try{const res=await loginCitizen(identifier.trim());if(!res.ok)setError(res.error||'Unable to sign in.');else nav(destination,{replace:true});}
    catch{setError('The registry service is unavailable. Please try again.');}
    finally{setBusy(false);}
  }
  return <main className="tl-login">
    <div className="tl-login-art" aria-hidden="true"/><div className="tl-login-shade" aria-hidden="true"/>
    <motion.header className="tl-login-top" initial={{opacity:0,y:-12}} animate={{opacity:1,y:0}}><Link to="/"><Brand subtitle="CITIZEN PORTAL"/></Link><Link className="tl-back-link" to="/"><ArrowLeft size={16}/> Back to explorer</Link></motion.header>
    <div className="tl-login-grid">
      <motion.section className="tl-login-copy" variants={{hidden:{},visible:{transition:{staggerChildren:.11}}}} initial="hidden" animate="visible">
        <motion.div variants={entrance} className="tl-login-kicker"><span className="tl-kicker-line"/><MapPin size={15}/> LAND RECORDS & TITLES</motion.div>
        <motion.h1 variants={entrance}>Your land.<br/> Your rights.<br/> <em>Protected.</em></motion.h1>
        <motion.p variants={entrance}>Access your registered property records, manage ownership transfers and review verification activity in one place.</motion.p>
        <motion.div variants={entrance} className="tl-login-benefits"><span><ShieldCheck size={19}/> Role-based access</span><span><Layers3 size={19}/> Registry records</span></motion.div>
      </motion.section>
      <motion.section className="tl-login-card" variants={{hidden:{opacity:0,y:26,scale:.98},visible:{opacity:1,y:0,scale:1,transition:{duration:.55,delay:.13,ease:[.22,1,.36,1]}}}} initial="hidden" animate="visible">
        <div className="tl-login-card-mark"><ShieldCheck size={25} strokeWidth={1.65}/></div>
        <h2>Welcome back.</h2><p className="tl-login-subtitle">Sign in to your citizen workspace.</p>
        <div className="tl-demo-info"><InfoIcon/> <span>This is a demo registry. Use a provisioned test identity, not your personal credentials.</span></div>
        <div className="tl-auth-segments">{[['email',Mail,'Email'],['username',UserRound,'Username']].map(([v,Icon,label])=><button key={v} type="button" onClick={()=>{setMethod(v);setIdentifier('');setError('')}} className={method===v?'active':''}>{method===v&&<motion.span layoutId="auth-switch" className="tl-auth-switch-bg"/>}<Icon size={16}/>{label}</button>)}</div>
        <form onSubmit={submit} className="tl-auth-form">
          <label htmlFor="citizen-identifier">{method==='email'?'Registered email':'Registered username'}</label>
          <div className="tl-auth-field">{method==='email'?<Mail size={18}/>:<UserRound size={18}/>}<input id="citizen-identifier" autoComplete="username" required type={method==='email'?'email':'text'} value={identifier} onChange={e=>setIdentifier(e.target.value)} placeholder={method==='email'?'yourname@demo.local':'Your demo username'}/></div>
          <AnimatePresence>{error&&<motion.div className="tl-auth-error" initial={{opacity:0,height:0}} animate={{opacity:1,height:'auto'}} exit={{opacity:0,height:0}} role="alert"><AlertCircle size={17}/>{error}</motion.div>}</AnimatePresence>
          <motion.button whileHover={{scale:1.012}} whileTap={{scale:.985}} className="tl-gold-button tl-login-submit" disabled={busy} type="submit">{busy?<><LoaderCircle className="tl-spin" size={18}/> Opening workspace…</>:<>Continue to citizen portal <ArrowRight size={18}/></>}</motion.button>
        </form>
        <div className="tl-auth-demo"><button onClick={()=>setShowDemo(v=>!v)} className="tl-demo-toggle" aria-expanded={showDemo}>Choose a demo identity <ChevronDown size={16}/></button>
          <AnimatePresence>{showDemo&&<motion.div className="tl-demo-list" initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}}>{DEMO.map(d=><button key={d.identifier} onClick={()=>{setMethod('email');setIdentifier(d.identifier);setError('');setShowDemo(false)}}><span className="tl-demo-avatar">{d.name.split(' ').map(n=>n[0]).join('')}</span><span><strong>{d.name}</strong><small>{d.role}</small></span>{identifier===d.identifier?<CheckCircle2 size={16}/>:<ArrowRight size={16}/>}</button>)}</motion.div>}</AnimatePresence>
        </div>
        <button className="tl-digi-demo" type="button" onClick={()=>setDigiOpen(true)}><ShieldCheck size={16}/> Simulated DigiLocker consent <ArrowRight size={14}/></button>
        <p className="tl-login-help">Accounts are provisioned by the registry identity provider. Password verification and self-registration are not enabled in this demo.</p>
        <div className="tl-login-divider"/><Link className="tl-official-link" to="/auth/registrar"><Landmark size={18}/> Registrar or official? <span>Sign in <ArrowRight size={14}/></span></Link>
      </motion.section>
    </div>
    <DigiLockerModal isOpen={digiOpen} onClose={()=>setDigiOpen(false)} onComplete={(testIdentity)=>loginDigiLocker(testIdentity)} />
    <footer className="tl-login-footer"><span>© TitleLock · Cadastral registry demonstration</span><Link to="/how-it-works">How TitleLock works <ArrowRight size={14}/></Link></footer>
  </main>;
}
function InfoIcon(){return <ShieldCheck size={19} strokeWidth={1.5}/>}

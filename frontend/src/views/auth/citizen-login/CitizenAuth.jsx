import React,{useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {AnimatePresence,motion} from 'framer-motion';
import {ArrowLeft,ArrowRight,ShieldCheck,UserRound,MapPin,Layers3,ChevronDown,AlertCircle} from 'lucide-react';
import {useAuth} from '../../../context/AuthContext.jsx';
import {Brand} from '../../../components/redesign/Brand.jsx';
import {IndianPhoneField, publicError} from './IndianPhoneField.jsx';
import {OtpField} from './OtpField.jsx';
import {apiPost} from '../../../lib/api.js';
const entrance={hidden:{opacity:0,y:20},visible:{opacity:1,y:0,transition:{duration:.5,ease:[.22,1,.36,1]}}};
const DEMO = [
  {name:'Rajesh Kumar', phone:'2025550101'},
  {name:'Sunita Kumar', phone:'2025550102'},
  {name:'Ritu Bansal', phone:'2025550103'},
];
export function CitizenAuth(){
  const {loginCitizenOtp,user,isCitizen}=useAuth();
  const nav=useNavigate(),location=useLocation();
  const [phone,setPhone]=useState(location.state?.demoPhone||'');
  const [code,setCode]=useState('');
  const [demoCode,setDemoCode]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[showDemo,setShowDemo]=useState(false);

  const otpForm = useRef(null);
  useEffect(() => {
    if (/^[0-9]{6}$/.test(code)) otpForm.current?.requestSubmit();
  }, [code]);

  function changePhone(value){
    setPhone(value);
    setCode('');
    setDemoCode('');
    setError('');
  }
  const requested=location.state?.from?.pathname;
  const destination=requested?.startsWith('/citizen/')&&!requested.includes('/login')&&requested!=='/citizen/dashboard'?requested:'/';
  useEffect(()=>{if(user&&isCitizen)nav(destination,{replace:true})},[user,isCitizen,destination,nav]);
  async function requestCode(){
    setBusy(true);
    setError('');
    try {
      const result = await apiPost('/auth/citizen/otp/request', {phone});
      setCode('');
      setDemoCode(result.demo_code);
    } catch (failure) {
      setError(publicError(failure.message));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event){
    event.preventDefault();
    if (!demoCode) return;
    setBusy(true);
    setError('');
    try {
      const result = await loginCitizenOtp(phone,code);
      if (result.ok) nav(destination,{replace:true});
      else setError(publicError(result.error));
    } finally {
      setBusy(false);
    }
  }
  return <main className={'tl-login tl-auth-compact'+(demoCode?' tl-auth-otp-active':'')}>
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
        {!demoCode&&<div className="tl-demo-info"><InfoIcon/> <span>Use a fictional phone number. Your OTP appears on screen.</span></div>}
        <form ref={otpForm} onSubmit={submit} className="tl-auth-form">
          <IndianPhoneField id="citizen-phone" value={phone} onChange={changePhone} disabled={busy}/>
          {demoCode&&<>
            <label htmlFor="citizen-otp">One-time password</label>
            <OtpField id="citizen-otp" value={code} onChange={setCode} disabled={busy}/>
            <p className="tl-login-help" role="status">OTP <strong>{demoCode}</strong> · Valid for 5 minutes</p>
          </>}
          {error&&<p className="tl-auth-error" role="alert"><AlertCircle size={17}/>{error}</p>}
          <button className="tl-demo-toggle" type="button" disabled={busy || phone.length !== 10} onClick={requestCode}>
            {demoCode ? 'Get a new OTP' : 'Get OTP'}
          </button>
          <button className="tl-gold-button tl-login-submit" disabled={busy || !demoCode || !/^\d{6}$/.test(code)} type="submit">
            {busy ? 'Please wait…' : 'Login'} <ArrowRight size={18}/>
          </button>
        </form>
        {!demoCode&&<div className="tl-auth-demo"><button type="button" disabled={busy} onClick={()=>setShowDemo(v=>!v)} className="tl-demo-toggle" aria-expanded={showDemo}>Choose a test identity <ChevronDown size={16}/></button>
          <AnimatePresence>{showDemo&&<motion.div className="tl-demo-list" initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}}>
            {DEMO.map(identity=><button type="button" disabled={busy} key={identity.phone} onClick={()=>{changePhone(identity.phone);setShowDemo(false)}}>
              <span><strong>{identity.name}</strong><small>{identity.phone}</small></span><ArrowRight size={16}/>
            </button>)}
          </motion.div>}</AnimatePresence>
        </div>}
        <Link className="tl-official-link" to="/citizen/signup"><UserRound size={18}/> New user? <span>Sign up <ArrowRight size={14}/></span></Link>
      </motion.section>
    </div>
  </main>;
}
function InfoIcon(){return <ShieldCheck size={19} strokeWidth={1.5}/>}

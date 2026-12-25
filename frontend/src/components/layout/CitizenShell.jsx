import React,{useState,useEffect,useRef} from 'react';
import {Link,NavLink,useLocation,useNavigate} from 'react-router-dom';
import {motion} from 'framer-motion';
import {useAuth} from '../../context/AuthContext.jsx';
import {Home,FileText,ArrowRightLeft,Map,Users,ShoppingBag,KeyRound,AlertTriangle,Bell,UserRound,LogOut,LayoutGrid,ShieldCheck,Moon,Sun,ChevronDown,Search,Settings} from 'lucide-react';
import {Brand} from '../redesign/Brand.jsx';
const propertyWorkspaceRoutes = new Set([
  '/citizen/dashboard',
  '/citizen/my-properties',
  '/citizen/transfers',
]);

const themeKeys = {
  property: 'tl-property-workspace-theme',
  citizen: 'tl-citizen-theme',
};

export function CitizenShell({children}){
  const {user,logout,isDeceased}=useAuth(),location=useLocation(),navigate=useNavigate();
  const [openPanel,setOpenPanel]=useState(null),[search,setSearch]=useState('');
  const servicesRef=useRef(null),profileRef=useRef(null);
  const servicesTrigger=useRef(null),profileTrigger=useRef(null);
  const menu=openPanel==='profile',more=openPanel==='services';
  const propertyWorkspace = propertyWorkspaceRoutes.has(location.pathname.replace(/\/$/, ''));
  const themeScope = propertyWorkspace ? 'property' : 'citizen';
  const [darkThemes, setDarkThemes] = useState(() => ({
    property: localStorage.getItem(themeKeys.property) !== 'light',
    citizen: localStorage.getItem(themeKeys.citizen) === 'dark',
  }));
  const dark = darkThemes[themeScope];

  function toggleTheme() {
    const nextDark = !dark;
    localStorage.setItem(themeKeys[themeScope], nextDark ? 'dark' : 'light');
    setDarkThemes((themes) => ({ ...themes, [themeScope]: nextDark }));
  }
  useEffect(()=>{setOpenPanel(null)},[location.key]);
  useEffect(()=>{
    if(!openPanel)return;
    const panel=openPanel==='services'?servicesRef:profileRef;
    const trigger=openPanel==='services'?servicesTrigger:profileTrigger;
    function dismissOutside(event){
      if(!panel.current?.contains(event.target))setOpenPanel(null);
    }
    function dismissWithEscape(event){
      if(event.key!=='Escape')return;
      setOpenPanel(null);
      trigger.current?.focus();
    }
    document.addEventListener('pointerdown',dismissOutside);
    document.addEventListener('keydown',dismissWithEscape);
    return ()=>{
      document.removeEventListener('pointerdown',dismissOutside);
      document.removeEventListener('keydown',dismissWithEscape);
    };
  },[openPanel]);
  const name=user?.name||user?.username||'Citizen';
  const initials=name.split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase();
  const primary=[['/citizen/dashboard','Dashboard',Home],['/citizen/my-properties','My Properties',FileText],['/citizen/transfers','Transactions',ArrowRightLeft],['/explore','Parcel Explorer',Map]];
  const additional=[['/citizen/associated-properties','Associated properties',Users],['/citizen/purchases','Purchases & deeds',ShoppingBag],['/citizen/sell-keys','Sell tokens',KeyRound],['/citizen/succession','Succession & heirs',FileText],['/citizen/key-recovery','Key recovery',AlertTriangle],['/citizen/notifications','Notifications',Bell],['/citizen/account','Profile & identity',UserRound]];
  const signout=async()=>{try{await logout()}finally{navigate('/citizen/login',{replace:true})}};
  function item([to,label,Icon]){return <NavLink key={to} to={to} title={label} aria-label={label} onClick={()=>setOpenPanel(null)} className={({isActive})=>'tl-citizen-link '+(isActive?'active':'')}><Icon size={19} aria-hidden="true"/><span>{label}</span></NavLink>}
  return <div className={'tl-citizen'+(dark?' tl-citizen-dark':'')+(propertyWorkspace&&dark?' tl-property-workspace-dark':'')}>
    <div className="tl-citizen-main">
      <header className="tl-citizen-header tl-workspace-header">
        <Link to="/citizen/dashboard" className="tl-workspace-brand" aria-label="TitleLock citizen dashboard"><Brand subtitle="PROPERTY WORKSPACE"/></Link>
        <nav className="tl-workspace-nav" aria-label="Citizen navigation">
          {primary.map(item)}
          <div ref={servicesRef} className="tl-workspace-services">
            <button ref={servicesTrigger} type="button" className="tl-citizen-link" title="Additional services" aria-label="Additional services" aria-expanded={more} aria-controls={more?'citizen-services':undefined} onClick={()=>setOpenPanel(current=>current==='services'?null:'services')}>
              <LayoutGrid size={19} aria-hidden="true"/>
            </button>
            {more&&<div id="citizen-services" className="tl-account-menu tl-services-menu">
              {additional.map(item)}
            </div>}
          </div>
        </nav>
        <form className="tl-citizen-search" onSubmit={e=>{e.preventDefault();if(search.trim())navigate('/explore?ulpin='+encodeURIComponent(search.trim()))}}><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search ULPIN" placeholder="Search by parcel ID…"/></form>
        <div className="tl-citizen-top-actions"><button title="Toggle theme" onClick={toggleTheme} aria-label="Toggle theme">{dark?<Sun size={19}/>:<Moon size={19}/>}</button><Link to="/citizen/notifications" title="Notifications" aria-label="Notifications"><Bell size={19}/></Link>
          <div ref={profileRef} className="tl-workspace-profile">
            <button ref={profileTrigger} className="tl-user-trigger" type="button" title="Profile menu" aria-label="Profile menu" aria-expanded={menu} aria-controls={menu?'citizen-profile':undefined} onClick={()=>setOpenPanel(current=>current==='profile'?null:'profile')}>
              <span className="tl-avatar">{initials}</span><ChevronDown size={16} aria-hidden="true"/>
            </button>
            {menu&&<motion.div id="citizen-profile" className="tl-account-menu" initial={{opacity:0,y:-6}} animate={{opacity:1,y:0}}>
              <div className="tl-account-identity"><strong>{name}</strong><small>{user?.email||user?.username}</small></div>
              <button onClick={toggleTheme}>{dark?<Sun/>:<Moon/>}<span><strong>Theme Appearance</strong><small>Currently {dark?'Dark':'Light'} Mode</small></span></button>
              <Link to="/citizen/account" onClick={()=>setOpenPanel(null)}><UserRound/><span><strong>Profile & Identity</strong><small>Account and credential details</small></span></Link>
              <Link to="/citizen/key-recovery" onClick={()=>setOpenPanel(null)}><Settings/><span><strong>Account & key recovery</strong><small>Credential recovery</small></span></Link>
              <Link to="/citizen/my-properties" onClick={()=>setOpenPanel(null)}><ShieldCheck/><span><strong>Title protection</strong><small>Registered property status</small></span></Link>
              <button onClick={signout} className="tl-logout"><LogOut/><span>Log out</span></button>
            </motion.div>}
          </div>
        </div>
      </header>
      <main className="tl-citizen-content" id="workspace">
        {isDeceased&&<div className="tl-citizen-warning">Deceased account — transfers locked. <Link to="/citizen/succession">View succession case</Link></div>}
        <motion.div key={location.pathname} initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.25}}>{children}</motion.div>
      </main>
      <footer className="tl-citizen-footer"><span>© TitleLock · Land records assistance</span><Link to="/">Public map</Link></footer>
    </div>
  </div>
}

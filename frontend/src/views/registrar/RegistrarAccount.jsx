import React from "react";
import { Building2, IdCard, MapPin } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";

export function registrarPhoto(user) {
  if (user.photo_url) return user.photo_url;
  const demo = user.username === "demo-registrar" || user.id === "USR-REG-001";
  return demo && user.badge?.toUpperCase() === "GOV-REG-0182" ? "/demo-registrar.jpg" : null;
}

export function RegistrarAccount() {
  const { user } = useAuth();
  const photo = registrarPhoto(user);
  const demo = photo === "/demo-registrar.jpg";
  const designation = user.designation || (demo ? "Sub-Registrar" : "Registrar");
  const office = user.organization || (demo ? "Office of the Sub-Registrar, Noida-II" : "Not provided");
  const location = user.office_address || (demo ? "Noida, Gautam Buddha Nagar, Uttar Pradesh" : "Not provided");
  return (
    <article className="reg-profile">
      <header className="reg-profile-header">
        {photo ? <img src={photo} alt={demo ? "Demo profile photo" : user.name} /> :
          <span className="reg-profile-initials">{user.name.split(" ").map(word => word[0]).slice(0, 2).join("")}</span>}
        <div>
          <h1>{user.name}</h1>
          <p>{designation}</p>
          <span><MapPin size={16} />{user.jurisdiction || "Noida and Greater Noida"}</span>
        </div>
        {demo && <small>Demo account</small>}
      </header>
      <div className="reg-profile-details">
        <section>
          <h2><IdCard size={21} />Official credentials</h2>
          <dl>
            <dt>Government ID · Registrar badge</dt><dd>{user.badge}</dd>
            <dt>Employee ID</dt><dd>{user.id}</dd>
            <dt>Username</dt><dd>{user.username}</dd>
            <dt>Role</dt><dd>Registrar</dd>
          </dl>
        </section>
        <section>
          <h2><Building2 size={21} />Office &amp; contact</h2>
          <dl>
            <dt>Office</dt><dd>{office}</dd>
            <dt>Office address</dt><dd>{location}</dd>
            <dt>Official email</dt><dd>{user.email || (demo ? "priya.registrar@demo.local" : "Not provided")}</dd>
            <dt>Residential address</dt><dd>{user.address || "Not provided"}</dd>
          </dl>
        </section>
      </div>
    </article>
  );
}

export default RegistrarAccount;

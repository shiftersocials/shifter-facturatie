import { useState, useMemo, useEffect, useCallback } from "react";
import {
  AlertTriangle, BellRing, Check, ArrowRight, Receipt, Users,
  LayoutDashboard, Layers, Clock, ChevronDown, ChevronRight, Equal, Archive, LogOut, Mail
} from "lucide-react";
import { supabase } from "./supabaseClient";

const eur = (n) => new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR" }).format(Number(n) || 0);
const datum = (s) => (s ? new Date(s).toLocaleDateString("nl-BE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
const maandLabel = (ym) => { const t = new Date(ym + "-01").toLocaleDateString("nl-BE", { month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };
const todayISO = () => new Date().toISOString().slice(0, 10);

// Netto saldo: positief = Diego (netto) verschuldigd aan Ian; negatief = omgekeerd
function netto(dni, ind) {
  const n = Math.round((dni - ind) * 100) / 100;
  if (n > 0) return { amount: n, richting: "Diego → Ian", factuur: "Ian factureert Diego", gelijk: false };
  if (n < 0) return { amount: -n, richting: "Ian → Diego", factuur: "Diego factureert Ian", gelijk: false };
  return { amount: 0, richting: "Gelijk", factuur: "Geen factuur nodig", gelijk: true };
}

const mapRow = (r) => ({
  id: r.id,
  nr: r.factuurnummer,
  klant: r.klant || "—",
  factuurdatum: r.factuurdatum,
  vervaldatum: r.vervaldatum,
  bedrag: Number(r.bedrag_excl),
  btwBedrag: Number(r.btw_bedrag),
  totaal: Number(r.totaal_incl),
  ianAandeel: Number(r.ian_aandeel),
  diegoAandeel: Number(r.diego_aandeel),
  ontvangen: r.ontvangen_door,
  status: r.betaalstatus,
  betaald_op: r.betaald_op,
  verrekend: r.verrekend,
  verrekend_op: r.verrekend_op,
  reminder: r.laatste_reminder_op,
  overDatum: r.over_datum,
  late: Number(r.dagen_te_laat) || 0,
  actief: r.betaalstatus === "Betaald" && !r.verrekend,
});

const mapKlant = (k) => ({
  id: k.id, naam: k.naam, contact: k.contactpersoon, dienst: k.dienst,
  fee: k.maandelijkse_fee, volgende: k.volgende_factuur_datum,
});

// ───────────────────────── Login ─────────────────────────
function Login() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email) return;
    setBusy(true); setErr("");
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (error) setErr(error.message); else setSent(true);
  };

  return (
    <div className="login-root">
      <Styles />
      <div className="login-card">
        <div className="brand" style={{ marginBottom: 22 }}><div className="mark" /><div className="txt">Facturatie<small>SHIFTER SOCIALS</small></div></div>
        {sent ? (
          <div>
            <div className="login-title">Check je mailbox</div>
            <p className="muted" style={{ marginTop: 8 }}>We stuurden een inloglink naar <strong>{email}</strong>. Klik die om binnen te komen.</p>
          </div>
        ) : (
          <div>
            <div className="login-title">Inloggen</div>
            <p className="muted" style={{ margin: "8px 0 18px" }}>Je krijgt een magic link in je mailbox — geen wachtwoord nodig.</p>
            <input className="login-input" type="email" placeholder="jouw@email.be" value={email}
              onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} />
            {err && <div style={{ color: "var(--red)", fontSize: 13, marginTop: 8 }}>{err}</div>}
            <button className="btn btn-pay" style={{ marginTop: 14, width: "100%", justifyContent: "center", padding: "11px" }} onClick={submit} disabled={busy}>
              <Mail size={15} /> {busy ? "Versturen..." : "Stuur magic link"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── Dashboard ─────────────────────────
function Dashboard({ session }) {
  const [rows, setRows] = useState([]);
  const [klanten, setKlanten] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("overzicht");
  const [klantFilter, setKlantFilter] = useState("alle");
  const [sort, setSort] = useState("datum");
  const [vanDatum, setVanDatum] = useState("");
  const [totDatum, setTotDatum] = useState("");
  const [openKey, setOpenKey] = useState(null);

  const load = useCallback(async () => {
    const [f, k] = await Promise.all([
      supabase.from("facturen_overzicht").select("*").order("factuurdatum", { ascending: false }),
      supabase.from("klanten").select("*").order("naam"),
    ]);
    if (f.data) setRows(f.data.map(mapRow));
    if (k.data) setKlanten(k.data.map(mapKlant));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const ch = supabase.channel("facturatie-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "verkoopfacturen" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "klanten" }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  const data = rows;

  const diegoNaarIan = data.filter((f) => f.actief && f.ontvangen === "Diego").reduce((s, f) => s + f.ianAandeel, 0);
  const ianNaarDiego = data.filter((f) => f.actief && f.ontvangen === "Ian").reduce((s, f) => s + f.diegoAandeel, 0);
  const saldo = netto(diegoNaarIan, ianNaarDiego);
  const aantalOpen = data.filter((f) => f.actief).length;

  const now = new Date();
  const curMonth = now.toISOString().slice(0, 7);
  const curYear = String(now.getFullYear());
  const curQ = Math.ceil((now.getMonth() + 1) / 3);
  const omzetMaand = data.filter((f) => (f.factuurdatum || "").slice(0, 7) === curMonth).reduce((s, f) => s + f.bedrag, 0);
  const omzetJaar = data.filter((f) => (f.factuurdatum || "").slice(0, 4) === curYear).reduce((s, f) => s + f.bedrag, 0);
  const btwReserve = data.filter((f) => (f.factuurdatum || "").slice(0, 4) === curYear && Math.ceil(parseInt((f.factuurdatum || "0-00").slice(5, 7), 10) / 3) === curQ).reduce((s, f) => s + f.btwBedrag, 0);
  const openstaand = data.filter((f) => f.status !== "Betaald").reduce((s, f) => s + f.totaal, 0);
  const overdue = data.filter((f) => f.overDatum).sort((a, b) => b.late - a.late);
  const overdueBedrag = overdue.reduce((s, f) => s + f.totaal, 0);

  const facturenView = useMemo(() => {
    let v = [...data];
    if (klantFilter !== "alle") v = v.filter((f) => f.klant === klantFilter);
    if (vanDatum) v = v.filter((f) => f.factuurdatum >= vanDatum);
    if (totDatum) v = v.filter((f) => f.factuurdatum <= totDatum);
    v.sort((a, b) => {
      if (sort === "klant") return a.klant.localeCompare(b.klant);
      if (sort === "verval_asc") return new Date(a.vervaldatum) - new Date(b.vervaldatum);
      if (sort === "verval_desc") return new Date(b.vervaldatum) - new Date(a.vervaldatum);
      return new Date(b.factuurdatum) - new Date(a.factuurdatum);
    });
    return v;
  }, [data, klantFilter, sort, vanDatum, totDatum]);

  const grp = (rs) => { let dni = 0, ind = 0; rs.forEach((f) => { if (f.ontvangen === "Diego") dni += f.ianAandeel; else ind += f.diegoAandeel; }); return { dni, ind, net: netto(dni, ind) }; };

  const maanden = useMemo(() => {
    const paid = data.filter((f) => f.status === "Betaald");
    const m = {};
    paid.forEach((f) => {
      const ym = (f.betaald_op || f.factuurdatum || "").slice(0, 7);
      if (!ym) return;
      if (!m[ym]) m[ym] = { maand: ym, open: [], settled: [] };
      (f.verrekend ? m[ym].settled : m[ym].open).push(f);
    });
    return Object.values(m).map((x) => ({
      ...x, openCalc: grp(x.open), settledCalc: grp(x.settled),
      verrekendOp: x.settled.map((f) => f.verrekend_op).filter(Boolean).sort().slice(-1)[0] || null,
    })).sort((a, b) => b.maand.localeCompare(a.maand));
  }, [data]);

  const teVereffenen = maanden.filter((m) => m.open.length > 0);
  const vereffend = maanden.filter((m) => m.settled.length > 0);

  const markBetaald = async (id) => { await supabase.from("verkoopfacturen").update({ betaalstatus: "Betaald", betaald_op: todayISO() }).eq("id", id); load(); };
  const markReminder = async (id) => { await supabase.from("verkoopfacturen").update({ laatste_reminder_op: todayISO() }).eq("id", id); load(); };
  const vereffenMaand = async (rs) => { const ids = rs.map((f) => f.id); await supabase.from("verkoopfacturen").update({ verrekend: true, verrekend_op: todayISO() }).in("id", ids); load(); };

  const statusChip = (f) => {
    if (f.status === "Betaald") return <span className="chip chip-paid"><Check size={12} /> Betaald</span>;
    if (f.overDatum) return <span className="chip chip-danger"><AlertTriangle size={12} /> Over datum</span>;
    return <span className="chip chip-open"><Clock size={12} /> Open</span>;
  };
  const TabBtn = ({ id, icon: I, label }) => (
    <button className={`tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}><I size={15} /> {label}</button>
  );

  const detailTable = (rs) => (
    <table>
      <thead><tr><th>Factuur</th><th>Klant</th><th>Betaald op</th><th>Ontvangen</th><th>Bedrag excl.</th><th>Aandeel</th></tr></thead>
      <tbody>
        {rs.map((f) => (
          <tr key={f.id}>
            <td className="muted num">{f.nr}</td>
            <td className="kn">{f.klant}</td>
            <td className="num">{datum(f.betaald_op)}</td>
            <td className="muted">{f.ontvangen}</td>
            <td className="num">{eur(f.bedrag)}</td>
            <td className="num"><strong>{eur(f.ontvangen === "Diego" ? f.ianAandeel : f.diegoAandeel)}</strong> <span className="muted">{f.ontvangen === "Diego" ? "→ Ian" : "→ Diego"}</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="root">
      <Styles />
      <div className="wrap">
        <div className="top">
          <div className="brand"><div className="mark" /><div className="txt">Facturatie<small>SHIFTER SOCIALS</small></div></div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div className="tabs">
              <TabBtn id="overzicht" icon={LayoutDashboard} label="Overzicht" />
              <TabBtn id="facturen" icon={Receipt} label="Facturen" />
              <TabBtn id="verrekening" icon={Layers} label="Verrekening" />
              <TabBtn id="klanten" icon={Users} label="Klanten" />
            </div>
            <button className="btn" title={session?.user?.email} onClick={() => supabase.auth.signOut()}><LogOut size={14} /></button>
          </div>
        </div>

        {loading ? <div className="card empty">Laden…</div> : <>
          {tab === "overzicht" && (
            <>
              <div className="card bcard primary">
                <div className="dir">Netto te verrekenen · {aantalOpen} openstaand</div>
                <div className="big">{eur(saldo.amount)}</div>
                <div className="sub">{saldo.gelijk ? "Saldo is gelijk — geen factuur nodig" : <><span className="pijl">{saldo.richting}</span> · {saldo.factuur}</>}</div>
              </div>

              <div className="grid kpis" style={{ marginTop: 13 }}>
                <div className="card kpi"><div className="k">Omzet deze maand (excl.)</div><div className="v">{eur(omzetMaand)}</div></div>
                <div className="card kpi"><div className="k">Omzet dit jaar (excl.)</div><div className="v">{eur(omzetJaar)}</div></div>
                <div className="card kpi"><div className="k">Btw te reserveren (dit kwartaal)</div><div className="v">{eur(btwReserve)}</div></div>
                <div className="card kpi"><div className="k">Openstaand bij klanten</div><div className="v">{eur(openstaand)}</div></div>
                <div className="card kpi"><div className="k">Over datum</div><div className="v red">{overdue.length} · {eur(overdueBedrag)}</div></div>
              </div>

              <div className="sec"><BellRing size={17} /> Reminders — over datum {overdue.length > 0 && <span className="count-pill">{overdue.length}</span>}</div>
              <div className="card" style={{ padding: 0 }}>
                {overdue.length === 0 ? <div className="empty">Geen openstaande facturen over datum.</div> : (
                  <table>
                    <thead><tr><th>Klant</th><th>Factuur</th><th>Vervaldatum</th><th>Te laat</th><th>Bedrag incl.</th><th>Laatste reminder</th><th></th></tr></thead>
                    <tbody>
                      {overdue.map((f) => (
                        <tr key={f.id} className="rem-row">
                          <td className="kn">{f.klant}</td>
                          <td className="muted num">{f.nr}</td>
                          <td className="num">{datum(f.vervaldatum)}</td>
                          <td><span className={`late ${f.late >= 14 ? "hot" : ""}`}>{f.late} d</span></td>
                          <td className="num">{eur(f.totaal)}</td>
                          <td className="muted num">{f.reminder ? datum(f.reminder) : "nog geen"}</td>
                          <td><div className="actions">
                            <button className="btn btn-rem" onClick={() => markReminder(f.id)}><BellRing size={13} /> Reminder verstuurd</button>
                            <button className="btn btn-pay" onClick={() => markBetaald(f.id)}><Check size={13} /> Betaald</button>
                          </div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}

          {tab === "facturen" && (
            <>
              <div className="sec"><Receipt size={17} /> Alle verkoopfacturen</div>
              <div className="toolbar">
                <div className="field"><label>Klant</label>
                  <select value={klantFilter} onChange={(e) => setKlantFilter(e.target.value)}>
                    <option value="alle">Alle klanten</option>
                    {klanten.map((k) => <option key={k.id} value={k.naam}>{k.naam}</option>)}
                  </select>
                </div>
                <div className="field"><label>Sorteer</label>
                  <select value={sort} onChange={(e) => setSort(e.target.value)}>
                    <option value="datum">Factuurdatum (nieuw → oud)</option>
                    <option value="verval_asc">Vervaldatum (eerst vervallend)</option>
                    <option value="verval_desc">Vervaldatum (laatst vervallend)</option>
                    <option value="klant">Klant (A → Z)</option>
                  </select>
                </div>
                <div className="field"><label>Van</label>
                  <input type="date" value={vanDatum} onChange={(e) => setVanDatum(e.target.value)} />
                </div>
                <div className="field"><label>Tot</label>
                  <input type="date" value={totDatum} onChange={(e) => setTotDatum(e.target.value)} />
                </div>
                {(vanDatum || totDatum) && <button className="btn" onClick={() => { setVanDatum(""); setTotDatum(""); }}>Wis datums</button>}
              </div>
              <div className="card" style={{ padding: 0 }}>
                <table>
                  <thead><tr><th>Factuur</th><th>Klant</th><th>Datum</th><th>Vervaldatum</th><th>Bedrag excl.</th><th>Totaal</th><th>Ontvangen</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {facturenView.length === 0 ? <tr><td colSpan={9} className="empty">Geen facturen gevonden.</td></tr> : facturenView.map((f) => (
                      <tr key={f.id}>
                        <td className="muted num">{f.nr}</td>
                        <td className="kn">{f.klant}</td>
                        <td className="num">{datum(f.factuurdatum)}</td>
                        <td className="num">{datum(f.vervaldatum)}</td>
                        <td className="num">{eur(f.bedrag)}</td>
                        <td className="num">{eur(f.totaal)}</td>
                        <td className="muted">{f.ontvangen}</td>
                        <td>{statusChip(f)}{f.verrekend && <span className="chip chip-verr">Verrekend</span>}</td>
                        <td><div className="actions">{f.status !== "Betaald" && <button className="btn btn-pay" onClick={() => markBetaald(f.id)}><Check size={13} /> Betaald</button>}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === "verrekening" && (
            <>
              <div className="sec"><Layers size={17} /> Maandelijkse verrekening</div>
              <p className="lead">Jullie sturen maandelijks één onderlinge factuur. Het platform berekent per maand het netto-verschil — altijd maar één richting (of "gelijk"). Vereffende maanden blijven bewaard in de geschiedenis.</p>

              <div className="subsec"><Layers size={14} /> Te vereffenen</div>
              {teVereffenen.length === 0 ? <div className="card empty">Niets openstaand. Alles is vereffend.</div> : teVereffenen.map((m) => {
                const key = "open:" + m.maand, isOpen = openKey === key, c = m.openCalc;
                return (
                  <div className="card mcard" key={key}>
                    <div className="mhead">
                      <div className="mtitle" onClick={() => setOpenKey(isOpen ? null : key)}>
                        {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />} {maandLabel(m.maand)}
                        <span className="muted" style={{ fontFamily: "Hanken Grotesk", fontWeight: 600 }}>· {m.open.length} facturen</span>
                      </div>
                      <div className="mright">
                        <div className="mnet">
                          <div className="lab">Netto te factureren</div>
                          <div className="amt">{c.net.gelijk ? <><Equal size={18} /> {eur(0)}</> : <><span className="pijl">{c.net.richting}</span> {eur(c.net.amount)}</>}</div>
                          <div className="fact">{c.net.factuur}</div>
                        </div>
                        <button className={`btn btn-settle ${c.net.gelijk ? "eq" : ""}`} onClick={() => vereffenMaand(m.open)}>
                          <Check size={15} /> {c.net.gelijk ? "Markeer verrekend" : `Vereffen ${maandLabel(m.maand)}`}
                        </button>
                      </div>
                    </div>
                    {isOpen && <div className="mdetail"><div className="bruto">Bruto · Diego → Ian {eur(c.dni)} · Ian → Diego {eur(c.ind)}</div>{detailTable(m.open)}</div>}
                  </div>
                );
              })}

              <div className="subsec"><Archive size={14} /> Reeds vereffend</div>
              {vereffend.length === 0 ? <div className="card empty">Nog niets vereffend.</div> : vereffend.map((m) => {
                const key = "done:" + m.maand, isOpen = openKey === key, c = m.settledCalc;
                return (
                  <div className="card mcard done" key={key}>
                    <div className="mhead">
                      <div className="mtitle" onClick={() => setOpenKey(isOpen ? null : key)}>
                        {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />} {maandLabel(m.maand)}
                        <span className="chip chip-done"><Check size={12} /> Vereffend{m.verrekendOp ? ` op ${datum(m.verrekendOp)}` : ""}</span>
                      </div>
                      <div className="mright">
                        <div className="mnet">
                          <div className="lab">Verrekend</div>
                          <div className="amt done">{c.net.gelijk ? <><Equal size={18} /> {eur(0)}</> : <>{c.net.richting} {eur(c.net.amount)}</>}</div>
                          <div className="fact">{m.settled.length} facturen</div>
                        </div>
                      </div>
                    </div>
                    {isOpen && <div className="mdetail"><div className="bruto">Bruto · Diego → Ian {eur(c.dni)} · Ian → Diego {eur(c.ind)}</div>{detailTable(m.settled)}</div>}
                  </div>
                );
              })}
            </>
          )}

          {tab === "klanten" && (
            <>
              <div className="sec"><Users size={17} /> Klantopvolging</div>
              <div className="card" style={{ padding: 0 }}>
                <table>
                  <thead><tr><th>Klant</th><th>Contact</th><th>Dienst</th><th>Maandfee</th><th>Volgende factuur</th><th>Openstaand</th></tr></thead>
                  <tbody>
                    {klanten.length === 0 ? <tr><td colSpan={6} className="empty">Nog geen klanten.</td></tr> : klanten.map((k) => {
                      const open = data.filter((f) => f.klant === k.naam && f.status !== "Betaald").reduce((s, f) => s + f.totaal, 0);
                      const over = data.some((f) => f.klant === k.naam && f.overDatum);
                      return (
                        <tr key={k.id}>
                          <td className="kn">{k.naam}</td>
                          <td className="muted">{k.contact || "—"}</td>
                          <td>{k.dienst || "—"}</td>
                          <td className="num">{k.fee != null ? eur(k.fee) : "—"}</td>
                          <td className="num">{datum(k.volgende)}</td>
                          <td className="num">{open > 0 ? <span style={{ color: over ? "var(--red)" : "var(--ink)", fontWeight: 600 }}>{eur(open)}{over && " ⚠"}</span> : <span className="muted">—</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>}
      </div>
    </div>
  );
}

// ───────────────────────── Root ─────────────────────────
export default function App() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!ready) return <div className="root"><Styles /><div className="wrap"><div className="card empty">Laden…</div></div></div>;
  return session ? <Dashboard session={session} /> : <Login />;
}

// ───────────────────────── Styles ─────────────────────────
function Styles() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Archivo:wght@500;600;700;800&family=Hanken+Grotesk:wght@400;500;600;700&display=swap');
      :root {
        --bg:#F3F2F0; --card:#FFFFFF; --ink:#0B0B0B; --soft:#76746F; --line:#E4E2DD; --red:#DC1A1A;
      }
      .root { font-family:'Hanken Grotesk',sans-serif; background:var(--bg); color:var(--ink); min-height:100vh; padding:26px 20px 64px; line-height:1.45; }
      .wrap { max-width:1100px; margin:0 auto; }
      .top { display:flex; align-items:center; justify-content:space-between; margin-bottom:22px; flex-wrap:wrap; gap:12px; }
      .brand { display:flex; align-items:center; gap:11px; }
      .brand .mark { width:14px; height:26px; background:var(--red); border-radius:2px; transform:skewX(-12deg); }
      .brand .txt { font-family:'Archivo'; font-weight:800; font-size:23px; letter-spacing:-.02em; text-transform:uppercase; line-height:1; }
      .brand .txt small { display:block; font-family:'Hanken Grotesk'; font-weight:600; font-size:11px; letter-spacing:.14em; color:var(--soft); margin-top:3px; }
      .tabs { display:flex; gap:3px; background:var(--card); border:1px solid var(--line); border-radius:11px; padding:4px; }
      .tab { display:flex; align-items:center; gap:7px; border:0; background:transparent; color:var(--soft); font-family:inherit; font-size:13.5px; font-weight:600; padding:9px 13px; border-radius:8px; cursor:pointer; white-space:nowrap; }
      .tab.active { background:var(--ink); color:#fff; }
      .grid { display:grid; gap:13px; }
      .kpis { grid-template-columns:repeat(5,1fr); }
      @media(max-width:920px){ .kpis{ grid-template-columns:repeat(3,1fr); } }
      @media(max-width:600px){ .kpis{ grid-template-columns:1fr 1fr; } }
      .card { background:var(--card); border:1px solid var(--line); border-radius:15px; padding:18px 20px; }
      .bcard { position:relative; overflow:hidden; }
      .bcard.primary { background:var(--ink); color:#fff; padding:24px 26px; }
      .bcard.primary .dir { color:#9b9995; font-weight:700; font-size:12.5px; letter-spacing:.05em; text-transform:uppercase; }
      .bcard.primary .big { font-family:'Archivo'; font-weight:800; font-size:52px; letter-spacing:-.03em; margin:10px 0 5px; line-height:1; }
      .bcard.primary .sub { color:#cfcdc8; font-size:14px; display:flex; align-items:center; gap:9px; }
      .bcard.primary .sub .pijl { color:#ff5a4d; font-weight:700; }
      .bcard.primary:after { content:""; position:absolute; right:-26px; bottom:-40px; width:150px; height:150px; background:var(--red); opacity:.20; border-radius:50%; }
      .kpi .k { font-size:12px; color:var(--soft); font-weight:600; letter-spacing:.02em; }
      .kpi .v { font-family:'Archivo'; font-weight:700; font-size:24px; margin-top:9px; letter-spacing:-.01em; }
      .kpi .v.red { color:var(--red); }
      .sec { font-family:'Archivo'; font-weight:700; font-size:18px; letter-spacing:-.01em; margin:26px 2px 12px; display:flex; align-items:center; gap:9px; text-transform:uppercase; }
      .count-pill { font-family:'Hanken Grotesk'; font-size:12px; font-weight:700; background:var(--red); color:#fff; border-radius:20px; padding:2px 9px; }
      table { width:100%; border-collapse:collapse; }
      th { text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:.06em; color:var(--soft); font-weight:700; padding:11px 12px; border-bottom:1px solid var(--line); }
      td { padding:13px 12px; border-bottom:1px solid var(--line); font-size:14px; vertical-align:middle; }
      tr:last-child td { border-bottom:0; }
      .num { font-variant-numeric:tabular-nums; }
      .kn { font-weight:600; } .muted { color:var(--soft); font-size:13px; }
      .chip { display:inline-flex; align-items:center; gap:5px; font-size:11.5px; font-weight:700; padding:4px 10px; border-radius:7px; white-space:nowrap; }
      .chip-paid { background:var(--ink); color:#fff; }
      .chip-open { background:#ECEBE7; color:var(--soft); }
      .chip-danger { background:var(--red); color:#fff; }
      .chip-verr { background:#fff; color:var(--ink); border:1.5px solid var(--ink); margin-left:5px; }
      .chip-done { background:#EEF0EC; color:#3c6b4d; }
      .late { font-family:'Archivo'; font-weight:700; font-size:13px; color:var(--red); }
      .late.hot { background:var(--red); color:#fff; padding:3px 9px; border-radius:7px; }
      .btn { font-family:inherit; font-size:12.5px; font-weight:600; border-radius:8px; padding:7px 11px; cursor:pointer; border:1px solid var(--line); background:#fff; color:var(--ink); display:inline-flex; align-items:center; gap:6px; }
      .btn:hover { border-color:var(--ink); } .btn:disabled { opacity:.5; cursor:default; }
      .btn-pay { background:var(--ink); border-color:var(--ink); color:#fff; } .btn-pay:hover { background:#000; }
      .btn-rem { background:var(--red); border-color:var(--red); color:#fff; } .btn-rem:hover { background:#b81414; }
      .actions { display:flex; gap:7px; flex-wrap:wrap; justify-content:flex-end; }
      .empty { color:var(--soft); padding:24px 14px; font-size:14px; text-align:left; }
      .rem-row td { background:#FCF1F0; }
      .toolbar { display:flex; gap:10px; align-items:center; margin-bottom:13px; flex-wrap:wrap; }
      .field { display:flex; align-items:center; gap:7px; background:var(--card); border:1px solid var(--line); border-radius:9px; padding:7px 11px; }
      .field label { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.04em; color:var(--soft); }
      select, input[type="date"] { border:0; background:transparent; font-family:inherit; font-size:13.5px; font-weight:600; color:var(--ink); cursor:pointer; outline:none; }
      .mcard { margin-bottom:12px; } .mcard.done { background:#FAFAF8; }
      .mhead { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; }
      .mtitle { font-family:'Archivo'; font-weight:700; font-size:17px; display:flex; align-items:center; gap:9px; cursor:pointer; }
      .mright { display:flex; align-items:center; gap:20px; flex-wrap:wrap; }
      .mnet { text-align:right; }
      .mnet .lab { font-size:11px; text-transform:uppercase; letter-spacing:.05em; color:var(--soft); font-weight:700; }
      .mnet .amt { font-family:'Archivo'; font-weight:800; font-size:23px; letter-spacing:-.02em; display:flex; align-items:center; gap:8px; justify-content:flex-end; }
      .mnet .amt .pijl { color:var(--red); } .mnet .amt.done .pijl { color:var(--ink); }
      .mnet .fact { font-size:12px; color:var(--soft); font-weight:600; margin-top:1px; }
      .btn-settle { background:var(--red); border-color:var(--red); color:#fff; font-weight:700; padding:11px 16px; font-size:13.5px; }
      .btn-settle:hover { background:#b81414; } .btn-settle.eq { background:var(--ink); border-color:var(--ink); }
      .mdetail { margin-top:14px; border-top:1px solid var(--line); padding-top:4px; }
      .bruto { font-size:12.5px; color:var(--soft); padding:10px 2px 2px; font-weight:600; }
      .lead { font-size:14px; color:var(--soft); margin:2px 2px 16px; max-width:700px; }
      .subsec { font-family:'Hanken Grotesk'; font-weight:700; font-size:13px; text-transform:uppercase; letter-spacing:.05em; color:var(--soft); margin:22px 2px 11px; display:flex; align-items:center; gap:8px; }
      .login-root { font-family:'Hanken Grotesk',sans-serif; background:var(--bg); color:var(--ink); min-height:100vh; display:flex; align-items:center; justify-content:center; padding:20px; }
      .login-card { background:var(--card); border:1px solid var(--line); border-radius:18px; padding:34px 32px; width:100%; max-width:400px; }
      .login-title { font-family:'Archivo'; font-weight:800; font-size:24px; letter-spacing:-.01em; }
      .login-input { width:100%; border:1px solid var(--line); border-radius:9px; padding:11px 13px; font-family:inherit; font-size:14px; outline:none; }
      .login-input:focus { border-color:var(--ink); }
    `}</style>
  );
}

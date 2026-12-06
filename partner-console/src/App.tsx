import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AlertTriangle, BellRing, Building2, CheckCircle2, ChevronRight, ClipboardCheck, FileWarning, HeartHandshake, LogOut, Menu, Plus, RefreshCw, ShieldCheck, Users, X } from 'lucide-react';
import { configured, supabase } from './supabase';
import type { Membership, PartnerDashboard, PartnerRole, Tab } from './types';

const tabMeta: Array<{ id: Tab; label: string; icon: typeof BellRing }> = [
  { id: 'overview', label: 'Overview', icon: BellRing },
  { id: 'warnings', label: 'Warnings', icon: FileWarning },
  { id: 'care', label: 'Care handoffs', icon: HeartHandshake },
  { id: 'reports', label: 'Community reports', icon: ClipboardCheck },
  { id: 'team', label: 'Team', icon: Users },
];

async function invoke<T>(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('partner-pathway', { body });
  if (error) throw error;
  return data as T;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setBootError(true);
        setSession(data.session);
      })
      .catch(() => {
        if (active) setBootError(true);
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);
  if (!configured) return <StatePage title="Console is not configured" detail="Add the public Supabase URL and publishable key to this deployment. No service-role key belongs in the browser." />;
  if (booting) return <StatePage title="Opening the console" detail="Checking the local partner session…" busy />;
  if (bootError) return <StatePage title="The secure session could not be checked" detail="Check the connection and reload the console. No operational data was requested." action={<button className="primary" onClick={() => window.location.reload()}>Try again</button>} />;
  if (!session) return <SignIn />;
  return <PartnerGate session={session} />;
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (signInError) setError('Sign-in failed. Check the invitation and account details.');
    } catch {
      setError('The sign-in service could not be reached. Check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  return <main className="auth-shell"><section className="auth-story"><Brand /><p className="eyebrow">INVITE-ONLY OPERATIONS</p><h1>Close the loop after a health warning.</h1><p>Review information, keep response points current, and acknowledge limited care referrals. MedGuard does not declare outbreaks or replace clinical systems.</p><div className="auth-boundary"><ShieldCheck aria-hidden="true" /><span>Organization membership, MFA, RLS, and audit logs are required.</span></div></section><section className="auth-panel"><form onSubmit={submit}><p className="eyebrow">PARTNER SIGN IN</p><h2>Use your invited account</h2><label>Email<input autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label><label>Password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>{error ? <p className="form-error" role="alert">{error}</p> : null}<button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Continue'}</button><p className="form-note">There is no public registration. An organization administrator must invite each operator.</p></form></section></main>;
}

function PartnerGate({ session }: { session: Session }) {
  const [aal, setAal] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true); setAccessError(false);
    try {
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error) throw assurance.error;
      setAal(assurance.data?.currentLevel ?? null);
      if (assurance.data?.currentLevel === 'aal2') {
        const { data, error } = await supabase.from('pathway_organization_members').select('organization_id,role,pathway_organizations(id,name,operating_state,organization_type)').eq('status', 'active');
        if (error) throw error;
        setMemberships((data ?? []) as unknown as Membership[]);
      }
    } catch {
      setAccessError(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  if (loading) return <StatePage title="Checking partner access" detail="Verifying MFA and organization membership…" busy />;
  if (accessError) return <StatePage title="Partner access could not be verified" detail="The console could not confirm MFA and organization membership. Check the connection, then try again." action={<button className="primary" onClick={() => void refresh()}>Retry access check</button>} />;
  if (aal !== 'aal2') return <MfaGate onVerified={refresh} />;
  if (!memberships.length) return <StatePage title="No active partner invitation" detail="This account is secure, but it is not an active member of a MedGuard response organization." action={<button className="secondary" onClick={() => void supabase.auth.signOut()}>Sign out</button>} />;
  return <Console session={session} memberships={memberships} />;
}

function MfaGate({ onVerified }: { onVerified: () => Promise<void> }) {
  const initializationStarted = useRef(false);
  const [factorId, setFactorId] = useState('');
  const [qr, setQr] = useState('');
  const [manualSecret, setManualSecret] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const initialize = useCallback(async () => {
    if (initializationStarted.current) return;
    initializationStarted.current = true;
    setError('');
    try {
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError) throw listError;
      const verified = data?.totp.find((factor) => factor.status === 'verified');
      if (verified) { setFactorId(verified.id); return; }
      // Let Auth assign a unique name. An interrupted, unverified enrollment is
      // not returned by listFactors in every GoTrue version; a fixed friendly
      // name would then lock the operator out with mfa_factor_name_conflict.
      const enrolled = await supabase.auth.mfa.enroll({ factorType: 'totp' });
      if (enrolled.error) throw enrolled.error;
      setFactorId(enrolled.data.id); setQr(enrolled.data.totp.qr_code); setManualSecret(enrolled.data.totp.secret);
    } catch {
      setError('Authenticator setup could not start. Ask the MedGuard administrator to confirm that TOTP MFA is enabled, then retry.');
    }
  }, []);
  useEffect(() => { void initialize(); }, [initialize]);
  const retryInitialization = () => {
    initializationStarted.current = false;
    void initialize();
  };
  const verify = async (event: React.FormEvent) => {
    event.preventDefault(); if (!factorId) return; setBusy(true); setError('');
    const challenge = await supabase.auth.mfa.challenge({ factorId });
    if (challenge.error) { setError('The verification challenge could not start.'); setBusy(false); return; }
    const verified = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.data.id, code: code.trim() });
    setBusy(false); if (verified.error) { setError('That code was not accepted. Use the newest code and try again.'); return; }
    await onVerified();
  };
  return <main className="center-page"><section className="mfa-card"><div className="state-icon"><ShieldCheck /></div><p className="eyebrow">PARTNER MFA</p><h1>Confirm it is you</h1><p>{qr ? 'Scan this code with an authenticator app, then enter its six-digit code.' : factorId ? 'Enter the current code from your authenticator app.' : 'Preparing secure authenticator setup…'}</p>{qr ? <img className="qr" src={qr} alt="Authenticator enrollment QR code" /> : null}{manualSecret ? <details className="setup-key"><summary>Cannot scan the QR code?</summary><p>Enter this setup key in the authenticator app:</p><code>{manualSecret}</code></details> : null}{error ? <><p className="form-error" role="alert">{error}</p><button className="secondary" onClick={retryInitialization}>Retry setup</button></> : <form onSubmit={verify}><label>Authentication code<input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required /></label><button className="primary" disabled={busy || code.length !== 6 || !factorId}>{busy ? 'Checking…' : 'Verify and continue'}</button></form>}<button className="text-button" onClick={() => void supabase.auth.signOut()}>Use another account</button></section></main>;
}

function Console({ session, memberships }: { session: Session; memberships: Membership[] }) {
  const [membership, setMembership] = useState(memberships[0]);
  const [tab, setTab] = useState<Tab>('overview');
  const [data, setData] = useState<PartnerDashboard | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const navigationRef = useRef<HTMLElement>(null);
  const openMenuRef = useRef<HTMLButtonElement>(null);
  const load = useCallback(async () => {
    setBusy(true); setError('');
    try { setData(await invoke<PartnerDashboard>({ action: 'dashboard', organizationId: membership.organization_id })); }
    catch { setError('The operating view could not be loaded. Nothing was changed.'); }
    finally { setBusy(false); }
  }, [membership.organization_id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!menu || !window.matchMedia('(max-width: 860px)').matches) return;
    const previousOverflow = document.body.style.overflow;
    const focusable = navigationRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href]');
    const items = focusable ? Array.from(focusable) : [];
    document.body.style.overflow = 'hidden';
    items[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenu(false); return; }
      if (event.key !== 'Tab' || items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      openMenuRef.current?.focus();
    };
  }, [menu]);
  const command = async (body: Record<string, unknown>) => {
    setBusy(true); setError('');
    try { await invoke({ ...body, organizationId: membership.organization_id }); await load(); return true; }
    catch { setError('That action could not be completed. Refresh the record before trying again.'); setBusy(false); return false; }
  };
  const org = membership.pathway_organizations;
  return <div className="console-shell">
    <aside ref={navigationRef} className={menu ? 'sidebar open' : 'sidebar'} role={menu ? 'dialog' : undefined} aria-modal={menu || undefined} aria-label={menu ? 'Partner navigation' : undefined}>
      <div className="sidebar-top"><Brand /><button className="icon-button close-menu" aria-label="Close navigation" onClick={() => setMenu(false)}><X /></button></div>
      <div className="org-card"><Building2 /><div><strong>{org?.name ?? 'Partner organization'}</strong><span>{org?.operating_state ?? 'Operating scope not set'} · {membership.role.replace(/_/g, ' ')}</span></div></div>
      <nav aria-label="Partner console">{tabMeta.map((item) => { const Icon = item.icon; return <button key={item.id} className={tab === item.id ? 'nav-item active' : 'nav-item'} aria-current={tab === item.id ? 'page' : undefined} onClick={() => { setTab(item.id); setMenu(false); }}><Icon /><span>{item.label}</span></button>; })}</nav>
      <div className="sidebar-foot"><span>{session.user.email}</span><button className="nav-item" onClick={() => void supabase.auth.signOut()}><LogOut /><span>Sign out</span></button></div>
    </aside>
    {menu ? <button className="backdrop" aria-label="Close navigation" onClick={() => setMenu(false)} /> : null}
    <main className="workspace" aria-hidden={menu || undefined}>
      <header className="workspace-header">
        <button ref={openMenuRef} className="icon-button open-menu" aria-label="Open navigation" onClick={() => setMenu(true)}><Menu /></button>
        <div><p className="eyebrow">KWARA CHOLERA PATHWAY</p><h1>{tabMeta.find((item) => item.id === tab)?.label}</h1></div>
        <button className="refresh" aria-label="Refresh operational records" onClick={() => void load()} disabled={busy}><RefreshCw className={busy ? 'spin' : ''} /><span>Refresh</span></button>
      </header>
      {error ? <div className="error-banner" role="alert"><AlertTriangle /><span>{error}</span></div> : null}
      {!data ? <StatePage title="Loading operational records" detail="Fetching only records within this organization…" busy /> : <DashboardView tab={tab} data={data} command={command} busy={busy} />}
    </main>
  </div>;
}

function DashboardView({ tab, data, command, busy }: { tab: Tab; data: PartnerDashboard; command: Command; busy: boolean }) {
  if (tab === 'overview') return <Overview data={data} />;
  if (tab === 'warnings') return <WarningsView data={data} command={command} busy={busy} />;
  if (tab === 'care') return <CareOperationsView data={data} command={command} busy={busy} />;
  if (tab === 'reports') return <ReportsView data={data} command={command} busy={busy} />;
  return <TeamView data={data} command={command} busy={busy} />;
}

type Command = (body: Record<string, unknown>) => Promise<boolean>;

function TeamView({ data, command, busy }: { data: PartnerDashboard; command: Command; busy: boolean }) {
  if (data.role !== 'organization_admin') {
    return <section className="record-grid"><SectionIntro title="Organization members" copy="Only organization administrators can view and manage membership." /></section>;
  }
  return <section className="record-grid">
    <SectionIntro title="Organization members" copy="Access comes from organization membership and a verified MFA session, not profile metadata." />
    {data.members.map((item) => <MemberRecord key={item.user_id} item={item} currentUserId={data.userId} command={command} busy={busy} />)}
  </section>;
}

function MemberRecord({ item, currentUserId, command, busy }: { item: PartnerDashboard['members'][number]; currentUserId: string; command: Command; busy: boolean }) {
  const [role, setRole] = useState<PartnerRole>(item.role);
  const status = item.status === 'suspended' ? 'suspended' : 'active';
  const save = () => void command({ action: 'manage_member', memberUserId: item.user_id, memberRole: role, memberStatus: status });
  const toggleStatus = () => void command({ action: 'manage_member', memberUserId: item.user_id, memberRole: role, memberStatus: status === 'active' ? 'suspended' : 'active' });
  return <article className="record">
    <Status status={status} /><h2>{item.user_id === currentUserId ? 'Your membership' : 'Partner member'}</h2><p className="mono">{item.user_id}</p>
    <label className="member-role">Role<select value={role} onChange={(event) => setRole(event.target.value as PartnerRole)} disabled={busy}><option value="organization_admin">Organization admin</option><option value="health_reviewer">Health reviewer</option><option value="facility_coordinator">Facility coordinator</option><option value="observer">Read-only observer</option></select></label>
    <div className="record-actions"><button className="secondary small" disabled={busy || role === item.role} onClick={save}>Save role</button><button className="danger-quiet" disabled={busy || (item.user_id === currentUserId && status === 'active')} onClick={toggleStatus}>{status === 'active' ? 'Suspend access' : 'Restore access'}</button></div>
  </article>;
}

function WarningsView({ data, command, busy }: { data: PartnerDashboard; command: Command; busy: boolean }) {
  return <section className="record-grid">
    <SectionIntro title="Reviewed warnings" copy="A live warning needs an accepted source, exact scope, clinically reviewed guide, named reviewer, and expiry." />
    {['organization_admin', 'health_reviewer'].includes(data.role) ? <WarningDraftForm data={data} command={command} busy={busy} /> : null}
    {!data.warnings.length ? <EmptyRecord title="No warnings in this organization" copy="Create a draft from a checked source and reviewed action guide." /> : null}
    {data.warnings.map((item) => {
      const sourceStatus = item.pathway_source_candidates?.review_status ?? 'missing';
      const guideStatus = item.pathway_action_guide_versions?.review_status ?? 'missing';
      const recordClinicalReview = () => {
        const note = window.prompt('Record what was reviewed, by whom, and against which source. Do not approve without qualified clinical review.');
        if (note?.trim()) void command({ action: 'set_guide_status', guideId: item.action_guide_version_id, guideStatus: 'clinically_reviewed', clinicalReviewConfirmed: true, reviewNote: note.trim() });
      };
      return <article className="record" key={item.id}>
        <Status status={item.status} /><h2>{item.title}</h2><p>{item.scope_description}</p>
        <dl><div><dt>Publisher</dt><dd>{item.publisher}</dd></div><div><dt>Source review</dt><dd>{sourceStatus.replace(/_/g, ' ')}</dd></div><div><dt>Guide review</dt><dd>{guideStatus.replace(/_/g, ' ')}</dd></div><div><dt>Valid until</dt><dd>{new Date(item.valid_until).toLocaleString()}</dd></div></dl>
        <div className="record-actions">
          {item.source_candidate_id && sourceStatus !== 'accepted' && data.role !== 'observer' ? <button className="secondary small" disabled={busy} onClick={() => void command({ action: 'set_source_status', sourceCandidateId: item.source_candidate_id, sourceStatus: 'accepted' })}>Accept source</button> : null}
          {guideStatus !== 'clinically_reviewed' && data.role === 'health_reviewer' ? <button className="secondary small" disabled={busy} onClick={recordClinicalReview}>Record clinical review</button> : null}
          {item.status === 'draft' ? <button className="secondary small" disabled={busy} onClick={() => void command({ action: 'set_warning_status', warningId: item.id, warningStatus: 'in_review' })}>Start review</button> : null}
          {item.status === 'in_review' ? <button className="primary small" disabled={busy} onClick={() => void command({ action: 'set_warning_status', warningId: item.id, warningStatus: 'published' })}>Publish</button> : null}
          {item.status === 'published' ? <><button className="danger-quiet" disabled={busy} onClick={() => void command({ action: 'set_warning_status', warningId: item.id, warningStatus: 'withdrawn' })}>Withdraw</button><button className="secondary small" disabled={busy} onClick={() => void command({ action: 'set_warning_status', warningId: item.id, warningStatus: 'expired' })}>Mark expired</button></> : null}
        </div>
      </article>;
    })}
  </section>;
}

function WarningDraftForm({ data, command, busy }: { data: PartnerDashboard; command: Command; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const [sourceCandidateId, setSourceCandidateId] = useState(data.sourceCandidates[0]?.id ?? '');
  const [guideId, setGuideId] = useState(data.actionGuides[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [scope, setScope] = useState('');
  const [lgas, setLgas] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!validUntil) return;
    void command({
      action: 'create_warning_draft',
      sourceCandidateId,
      guideId,
      title,
      summary,
      state: 'Kwara',
      scopeDescription: scope,
      lgas: lgas.split(',').map((item) => item.trim()).filter(Boolean),
      validFrom: new Date().toISOString(),
      validUntil: new Date(validUntil).toISOString(),
    }).then((created) => {
      if (created) { setTitle(''); setSummary(''); setScope(''); setLgas(''); setValidUntil(''); setOpen(false); }
    });
  };
  if (!open) return <article className="record record-create"><Plus aria-hidden="true" /><h2>Prepare a warning draft</h2><p>Start from a checked source. Publishing remains a separate reviewed action.</p><button className="secondary small" onClick={() => setOpen(true)}>New draft</button></article>;
  return <article className="record entry-form">
    <Status status="draft" /><h2>New reviewed-warning draft</h2>
    <form onSubmit={submit}>
      <div className="form-grid">
        <label>Checked source<select value={sourceCandidateId} onChange={(event) => setSourceCandidateId(event.target.value)} required><option value="" disabled>Choose a source</option>{data.sourceCandidates.map((item) => <option key={item.id} value={item.id}>{item.publisher} · {item.title} · {item.review_status.replace(/_/g, ' ')}</option>)}</select></label>
        <label>Action guide<select value={guideId} onChange={(event) => setGuideId(event.target.value)} required><option value="" disabled>Choose a guide</option>{data.actionGuides.map((item) => <option key={item.id} value={item.id}>{item.title} · v{item.version} · {item.review_status.replace(/_/g, ' ')}</option>)}</select></label>
        <label>Warning title<input maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
        <label>Expires at<input type="datetime-local" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} required /></label>
      </div>
      <label>Plain-language summary<textarea minLength={20} maxLength={1200} value={summary} onChange={(event) => setSummary(event.target.value)} required /></label>
      <label>Exact geographic scope<textarea minLength={10} maxLength={800} value={scope} onChange={(event) => setScope(event.target.value)} required /></label>
      <label>Affected LGAs, separated by commas <span className="label-note">Leave blank only when the source is state-wide.</span><input value={lgas} onChange={(event) => setLgas(event.target.value)} /></label>
      <p className="form-note">This creates a draft only. Source acceptance, qualified guide review, named approval, and future expiry are still required before publication.</p>
      <div className="record-actions"><button className="primary small" disabled={busy || !data.sourceCandidates.length || !data.actionGuides.length}>Create draft</button><button type="button" className="text-button small" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  </article>;
}

function CareOperationsView({ data, command, busy }: { data: PartnerDashboard; command: Command; busy: boolean }) {
  return <section className="record-grid">
    <SectionIntro title="Care response" copy="Keep service verification current and acknowledge each limited referral explicitly." />
    <h2 className="subsection-heading">Response points</h2>
    {['organization_admin', 'facility_coordinator'].includes(data.role) ? <ResponsePointForm command={command} busy={busy} /> : null}
    {!data.responsePoints.length ? <EmptyRecord title="No response points registered" copy="A coordinator must add capabilities before a point can be time-bounded and verified." /> : null}
    {data.responsePoints.map((item) => <article className="record" key={item.id}>
      <Status status={item.verification_status} /><h2>{item.name}</h2><p>{item.state}{item.lga ? ` · ${item.lga}` : ''}</p>
      <p className="capability-list">{data.responsePointCapabilities.filter((capability) => capability.response_point_id === item.id).map((capability) => capability.capability.replace(/_/g, ' ')).join(' · ') || 'No cholera capability recorded'}</p>
      <dl><div><dt>Last verified</dt><dd>{item.last_verified_at ? new Date(item.last_verified_at).toLocaleString() : 'Not verified'}</dd></div><div><dt>Verification expires</dt><dd>{item.verification_expires_at ? new Date(item.verification_expires_at).toLocaleString() : 'Not set'}</dd></div></dl>
      {item.verification_status === 'verified' ? <button className="danger-quiet" disabled={busy} onClick={() => void command({ action: 'set_response_point_status', responsePointId: item.id, responsePointStatus: 'suspended' })}>Suspend listing</button> : item.verification_status !== 'training' ? <button className="secondary small" disabled={busy} onClick={() => void command({ action: 'set_response_point_status', responsePointId: item.id, responsePointStatus: 'verified', verificationExpiresAt: new Date(Date.now() + 7 * 86400000).toISOString() })}>Verify for 7 days</button> : null}
    </article>)}
    <h2 className="subsection-heading">Care handoffs</h2>
    {data.handoffs.map((item) => <article className="record" key={item.id}>
      <Status status={item.status} /><h2>{item.referral_code}</h2><p>{item.urgency_outcome.replace(/_/g, ' ')}</p>
      <dl><div><dt>Submitted</dt><dd>{new Date(item.created_at).toLocaleString()}</dd></div><div><dt>Expires</dt><dd>{new Date(item.expires_at).toLocaleString()}</dd></div></dl>
      {item.status === 'submitted' ? <div className="record-actions"><button className="primary small" disabled={busy} onClick={() => void command({ action: 'update_handoff', handoffId: item.id, handoffStatus: 'acknowledged' })}>Acknowledge</button><button className="danger-quiet" disabled={busy} onClick={() => void command({ action: 'update_handoff', handoffId: item.id, handoffStatus: 'declined' })}>Decline</button></div> : null}
      {item.status === 'acknowledged' ? <button className="secondary small" disabled={busy} onClick={() => void command({ action: 'update_handoff', handoffId: item.id, handoffStatus: 'arrived' })}>Mark arrived</button> : null}
      {item.status === 'arrived' ? <button className="secondary small" disabled={busy} onClick={() => void command({ action: 'update_handoff', handoffId: item.id, handoffStatus: 'closed' })}>Close handoff</button> : null}
    </article>)}
  </section>;
}

const capabilityOptions = ['assessment', 'oral_rehydration', 'stabilization', 'referral', 'information'];

function ResponsePointForm({ command, busy }: { command: Command; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [lga, setLga] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [directionsUrl, setDirectionsUrl] = useState('');
  const [capabilities, setCapabilities] = useState<string[]>([]);
  const toggle = (capability: string) => setCapabilities((current) => current.includes(capability) ? current.filter((item) => item !== capability) : [...current, capability]);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void command({ action: 'create_response_point', responsePointName: name, state: 'Kwara', lga, address, phone, directionsUrl, capabilities })
      .then((created) => {
        if (created) { setName(''); setLga(''); setAddress(''); setPhone(''); setDirectionsUrl(''); setCapabilities([]); setOpen(false); }
      });
  };
  if (!open) return <article className="record record-create"><Plus aria-hidden="true" /><h2>Register a response point</h2><p>Add its actual cholera capabilities first. Verification is a separate, expiring action.</p><button className="secondary small" onClick={() => setOpen(true)}>Add response point</button></article>;
  return <article className="record entry-form"><Status status="unverified" /><h2>New response point</h2><form onSubmit={submit}>
    <div className="form-grid"><label>Name<input maxLength={160} value={name} onChange={(event) => setName(event.target.value)} required /></label><label>LGA<input maxLength={120} value={lga} onChange={(event) => setLga(event.target.value)} /></label><label>Phone<input inputMode="tel" maxLength={32} value={phone} onChange={(event) => setPhone(event.target.value)} /></label><label>Directions URL<input type="url" inputMode="url" placeholder="https://…" value={directionsUrl} onChange={(event) => setDirectionsUrl(event.target.value)} /></label></div>
    <label>Address<textarea maxLength={400} value={address} onChange={(event) => setAddress(event.target.value)} required /></label>
    <fieldset><legend>Reviewed cholera capabilities</legend><div className="check-grid">{capabilityOptions.map((capability) => <label className="check" key={capability}><input type="checkbox" checked={capabilities.includes(capability)} onChange={() => toggle(capability)} /><span>{capability.replace(/_/g, ' ')}</span></label>)}</div></fieldset>
    <p className="form-note">The point stays hidden from public recommendations until a coordinator verifies it for a defined period.</p>
    <div className="record-actions"><button className="primary small" disabled={busy || !capabilities.length}>Save unverified point</button><button type="button" className="text-button small" onClick={() => setOpen(false)}>Cancel</button></div>
  </form></article>;
}

function ReportsView({ data, command, busy }: { data: PartnerDashboard; command: Command; busy: boolean }) {
  return <section className="record-grid">
    <SectionIntro title="Private review queue" copy="Community observations stay unverified and private until a named reviewer acts." />
    {data.reports.map((item) => <article className="record" key={item.id}>
      <Status status={item.review_status} /><h2>{item.reporter_type.replace(/_/g, ' ')}</h2><p>{item.state}{item.lga ? ` · ${item.lga}` : ''}</p><p className="report-observation">{item.observation}</p>
      <dl><div><dt>Received</dt><dd>{new Date(item.created_at).toLocaleString()}</dd></div><div><dt>Response acknowledgement</dt><dd>{item.response_acknowledged_at ? new Date(item.response_acknowledged_at).toLocaleString() : 'Not acknowledged'}</dd></div></dl>
      {['received', 'in_review'].includes(item.review_status) ? <div className="record-actions"><button className="secondary small" disabled={busy} onClick={() => void command({ action: 'review_community_report', reportId: item.id, reportStatus: 'in_review' })}>Review</button>{item.review_status === 'in_review' ? <button className="primary small" disabled={busy} onClick={() => void command({ action: 'review_community_report', reportId: item.id, reportStatus: 'escalated' })}>Escalate</button> : null}<button className="danger-quiet" disabled={busy} onClick={() => void command({ action: 'review_community_report', reportId: item.id, reportStatus: 'rejected' })}>Reject</button></div> : null}
      {item.review_status === 'escalated' && !item.response_acknowledged_at ? <button className="primary small" disabled={busy} onClick={() => void command({ action: 'acknowledge_community_response', reportId: item.id })}>Acknowledge response</button> : null}
    </article>)}
  </section>;
}

function Overview({ data }: { data: PartnerDashboard }) {
  const cards = useMemo(() => [
    { label: 'Unacknowledged handoffs', value: data.attention.unacknowledgedHandoffs, icon: HeartHandshake },
    { label: 'Pending reports', value: data.attention.pendingReports, icon: ClipboardCheck },
    { label: 'Warnings expiring soon', value: data.attention.expiringWarnings, icon: FileWarning },
    { label: 'Response points due', value: data.attention.staleResponsePoints, icon: Building2 },
  ], [data.attention]);
  return <><section className="attention-grid">{cards.map((card) => { const Icon = card.icon; return <article className="attention" key={card.label}><Icon /><strong>{card.value}</strong><span>{card.label}</span></article>; })}</section><section className="operating-note"><div><p className="eyebrow">OPERATING BOUNDARY</p><h2>Every record needs an accountable next owner.</h2></div><p>Government and clinical teams retain responsibility for outbreak declaration, diagnosis, treatment, surveillance, and WASH response. This console manages reviewed communication, care navigation, limited referrals, and acknowledgement.</p></section></>;
}

function SectionIntro({ title, copy }: { title: string; copy: string }) { return <header className="section-intro"><h2>{title}</h2><p>{copy}</p></header>; }
function EmptyRecord({ title, copy }: { title: string; copy: string }) { return <article className="record empty-record"><h2>{title}</h2><p>{copy}</p></article>; }
function Status({ status }: { status: string }) { return <span className={`status status-${status}`}>{status.replace(/_/g, ' ')}</span>; }
function Brand() { return <div className="brand"><span className="brand-mark"><ShieldCheck aria-hidden="true" /></span><span>MedGuard <small>Partners</small></span></div>; }
function StatePage({ title, detail, busy = false, action }: { title: string; detail: string; busy?: boolean; action?: React.ReactNode }) { return <main className="center-page"><section className="state-card">{busy ? <RefreshCw className="spin" aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}<h1>{title}</h1><p>{detail}</p>{action}</section></main>; }

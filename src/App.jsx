import { useState, useEffect, useRef } from 'react'
import {
  Layers,
  LayoutDashboard,
  History,
  Wifi,
  WifiOff,
  CheckCircle2,
  ArrowRight,
  Clock,
  Monitor,
  Cloud,
  FileText,
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff
} from 'lucide-react'

import './App.css'
import { saveOffline, loadOffline } from './offlineStore.js'

const defaultContext = { field: '', section: 'top', start: 0, end: 0,
  device: '', activity: 'Workspace opened', at: '1970-01-01T00:00:00.000Z' }
function deviceName() {
  const ua = navigator.userAgent
  return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Browser'
}
const KEY = 'continuum.workspace.v1'

const workflowSteps = ['Define requirements', 'Prepare design', 'Review prototype', 'Finalize delivery']
const emptyWorkflow = () => ({ completed: [], active: null, notes: '' })
function normalizeWorkflow(w) {
  return { completed: workflowSteps.filter(step => w?.completed?.includes(step)), active: workflowSteps.includes(w?.active) && !w?.completed?.includes(w.active) ? w.active : null, notes: typeof w?.notes === 'string' ? w.notes : '' }
}
const initial = {
  workflow: emptyWorkflow(),
  page: 'Workspace',
  context: defaultContext,
  title: 'Website redesign',
  draft: '',
  stage: 0,
  selected: 'Research',
  budget: '12000',
  spent: '3500',
  updated: null
}

const stages = [
  'Planning',
  'Design',
  'Review',
  'Delivery'
]

const tasks = [
  'Research',
  'Wireframes',
  'Prototype',
  'Testing'
]

function load() {
  try {
    return {
      ...initial,
      ...JSON.parse(localStorage.getItem(KEY) || '{}')
    }
  } catch {
    return initial
  }
}

function loadSync() {
  try {
    const value = JSON.parse(
      localStorage.getItem(KEY + '.sync') || 'null'
    )

    return value?.accessKey ? value : null
  } catch {
    return null
  }
}

function payloadOf(s) {
  return {
    workflow: normalizeWorkflow(s.workflow),
    projectName: s.title,
    draft: s.draft,
    budget: Number(s.budget),
    spent: Number(s.spent),
    stage: stages[s.stage],
    selectedTask: s.selected,
    context: { ...defaultContext, ...s.context, page: s.page }
  }
}

const mergeFields = { workflow: "Unfinished workflow", projectName: 'Project name', draft: 'Unfinished draft', budget: 'Budget', spent: 'Spent', stage: 'Workflow stage', selectedTask: 'Selected component' }
function cloudPayload(w) {
  return { workflow: normalizeWorkflow(w.workflow), projectName: w.projectName, draft: w.draft, budget: w.budget, spent: w.spent, stage: w.stage, selectedTask: w.selectedTask, context: { ...defaultContext, ...w.context, page: w.context?.page || 'Workspace' } }
}
function stateFromPayload(p) {
  return { workflow: normalizeWorkflow(p.workflow), title: p.projectName, draft: p.draft, budget: String(p.budget), spent: String(p.spent), stage: stages.indexOf(p.stage), selected: p.selectedTask, page: p.context.page, context: p.context }
}
function planMerge(base, local, remote) {
  const merged = { ...local }
  const fields = []
  for (const field of Object.keys(mergeFields)) {
    if (field === 'workflow') {
      const l = normalizeWorkflow(local.workflow), r = normalizeWorkflow(remote.workflow), b = normalizeWorkflow(base?.workflow)
      if (JSON.stringify(l) === JSON.stringify(r)) continue
      if (JSON.stringify(l) === JSON.stringify(b)) merged.workflow = r
      else if (JSON.stringify(r) !== JSON.stringify(b)) {
        if (l.notes !== r.notes && l.notes !== b.notes && r.notes !== b.notes) { fields.push(field); continue }
        const completed = workflowSteps.filter(s => l.completed.includes(s) || r.completed.includes(s))
        const active = [l.active, r.active].find(s => s && !completed.includes(s)) || null
        merged.workflow = { completed, active, notes: l.notes === b.notes ? r.notes : l.notes }
      }
      continue
    }
    if (local[field] === remote[field]) continue
    if (base && local[field] === base[field]) merged[field] = remote[field]
    else if (!base || remote[field] !== base[field]) fields.push(field)
  }
  // Keep local editing context; reset selection if its text changed.
  if (merged.draft !== local.draft || merged.projectName !== local.projectName) merged.context = { ...local.context, start: 0, end: 0 }
  return { merged, fields, local, remote }
}

function generateSecret() {
  const bytes = new Uint8Array(24)

  window.crypto.getRandomValues(bytes)

  return Array.from(
    bytes,
    byte => byte.toString(16).padStart(2, '0')
  ).join('')
}

export default function App() {

  const [state, setState] = useState(load)

  const [restored] = useState(
    () => Boolean(load().updated)
  )

  const [online, setOnline] = useState(
    navigator.onLine
  )

  const [saved, setSaved] = useState(true)
  const [offlineSaved, setOfflineSaved] = useState(false)

  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem(KEY + '.history') || '[]'
      )
    } catch {
      return []
    }
  })

  const [sync, setSync] = useState(loadSync)

  const [workspaceId, setWorkspaceId] = useState(
    () => sync?.id || 'continuum-secure-demo'
  )

  const [accessKey, setAccessKey] = useState(
    () => sync?.accessKey || ''
  )

  const [devices,setDevices] = useState([])
  const [guestLabel,setGuestLabel] = useState('')
  const [guestRole,setGuestRole] = useState('editor')
  const [guestKey,setGuestKey] = useState('')
  const [deviceMessage,setDeviceMessage] = useState('')
  const [showKey, setShowKey] = useState(false)

  const [busy, setBusy] = useState(false)

  const [cloudMessage, setCloudMessage] = useState(
    sync ? 'Linked workspace · Ready to synchronize' : 'Enter workspace ID and access key to connect'
  )

  const [conflict, setConflict] = useState(false)
  const [mergeInfo, setMergeInfo] = useState(null)
  const [choices, setChoices] = useState({})
  const [cloudHistory, setCloudHistory] = useState([])
  const [historyMessage, setHistoryMessage] = useState('')
  const [historyBusy, setHistoryBusy] = useState(false)
  const [description, setDescription] = useState('')
  const historyRequest = useRef(0)
  const recoveryReason = useRef(false)

  const [paused, setPaused] = useState(
    () => Boolean(sync?.paused)
  )

  const lock = useRef(false)
  const savingInBackground = useRef(false)
  const resume = state.updated ? state : null
  const [resumeRequest, setResumeRequest] = useState(null)
  const restoring = useRef(false)
  const mergeLock = useRef(false)
  mergeLock.current = Boolean(mergeInfo)
  function capture(patch) {
    if (restoring.current || lock.current || mergeLock.current) return
    setState(s => {
      const previous = { ...defaultContext, ...s.context }
      const next = { ...previous, ...patch }
      if (Object.keys(patch).every(k => previous[k] === next[k])) return s
      return { ...s, context: { ...next, device: deviceName(), at: new Date().toISOString() }, updated: new Date().toISOString() }
    })
  }
  function captureField(e) {
    const el = e.currentTarget
    capture({ field: el.dataset.resumeField, section: 'editor',
      start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0,
      activity: 'Editing ' + el.dataset.resumeField })
  }
  useEffect(() => {
    let timer
    const onScroll = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (restoring.current || lock.current) return
        const nodes = [...document.querySelectorAll('[data-resume-section]:not([data-resume-section="top"])')]
        const visible = nodes.filter(el => { const r = el.getBoundingClientRect(); return r.bottom > 80 && r.top < innerHeight * .65 })
        const section = window.scrollY < 80 ? 'top' : visible[0]?.dataset.resumeSection
        if (section && !document.activeElement?.dataset.resumeField) capture({ section })
      }, 250)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { clearTimeout(timer); window.removeEventListener('scroll', onScroll) }
  }, [])
  useEffect(() => {
    if (!resumeRequest || busy) return
    restoring.current = true
    const frame = requestAnimationFrame(() => {
      const c = resumeRequest.context || defaultContext
      const field = document.querySelector(`[data-resume-field="${c.field || ''}"]`)
      const section = document.querySelector(`[data-resume-section="${c.section || 'top'}"]`)
      if (field && resumeRequest.page === 'Workspace') {
        field.focus({ preventScroll: true })
        if (typeof field.selectionStart === 'number') field.setSelectionRange(Math.min(c.start || 0, field.value.length), Math.min(c.end || 0, field.value.length))
        field.scrollIntoView({ block: 'center' })
      } else if (section) section.scrollIntoView({ block: 'start' })
      else window.scrollTo(0, 0)
    })
    const timer = setTimeout(() => { restoring.current = false; setResumeRequest(null) }, 650)
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); restoring.current = false }
  }, [resumeRequest, busy])

  const workflow = normalizeWorkflow(state.workflow)
  const nextStep = workflowSteps.find(s => !workflow.completed.includes(s))
  const signature = JSON.stringify(payloadOf(state))

  const linked = Boolean(
    sync &&
    sync.id === workspaceId.trim() &&
    sync.accessKey === accessKey
  )

  const role = linked ? sync.role || "owner" : null
  const readOnly = role === "viewer" || role === "denied"
  const pending =
    linked && !readOnly && signature !== sync.signature

  const validCredentials =
    /^[a-zA-Z0-9_-]{1,80}$/.test(
      workspaceId.trim()
    ) &&
    accessKey.length >= 24 &&
    accessKey.length <= 128

  function rememberSync(value) {
    localStorage.setItem(
      KEY + '.sync',
      JSON.stringify(value)
    )

    setSync(value)
  }

  function pauseSync() {
    setPaused(true)

    if (sync) {
      try {
        rememberSync({
          ...sync,
          paused: true
        })
      } catch {
        setSaved(false)
      }
    }
  }

  function changeCredentials() {
    setGuestKey(''); setDevices([])
    pauseSync()
    setConflict(false)
    setMergeInfo(null)

    setCloudMessage(
      'Restore or save to connect secure workspace'
    )
  }

  function createAccessKey() {
    setAccessKey(generateSecret())
    setShowKey(true)

    changeCredentials()

    setCloudMessage(
      'Access key generated. Keep it private and save a copy.'
    )
  }

  function update(patch) {
    if (readOnly && !patch.page && !patch.context) return
    setState(s => ({
      ...s,
      ...patch,
      context: patch.context || { ...defaultContext, ...s.context,
        ...(patch.page ? { field: '', section: 'top', start: 0, end: 0 } : {}),
        device: deviceName(), activity: patch.page ? 'Opened ' + patch.page : 'Updated workspace', at: new Date().toISOString() },
      updated: new Date().toISOString()
    }))
  }

  // Automatically save local workspace
  useEffect(() => {
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify(state)
      )

      setSaved(true)

    } catch {
      setSaved(false)
    }
  }, [state])
  // Persistent IndexedDB workspace backup
useEffect(() => {
  let active = true

  setOfflineSaved(false)

  saveOffline('currentWorkspace', {
    state,
    history,
    pending: Boolean(pending),
    cloudVersion: sync?.version ?? null,
    savedAt: new Date().toISOString()
  })
    .then(() => {
      if (active) setOfflineSaved(true)
    })
    .catch(() => {
      if (active) setOfflineSaved(false)
    })

  return () => {
    active = false
  }
}, [state, history, pending, sync])
  // Detect internet connectivity
  useEffect(() => {

    const change = () => {
      setOnline(navigator.onLine)
    }

    window.addEventListener('online', change)
    window.addEventListener('offline', change)

    return () => {
      window.removeEventListener('online', change)
      window.removeEventListener('offline', change)
    }

  }, [])

  // Save local checkpoint
  function checkpoint() {

    const next = [
      {
        ...state,
        updated: new Date().toISOString()
      },
      ...history
    ].slice(0, 20)

    try {
      localStorage.setItem(
        KEY + '.history',
        JSON.stringify(next)
      )

      setHistory(next)

      return true

    } catch {
      setSaved(false)
      return false
    }
  }

  // Secure cloud saving and restoration
  async function cloud(action, automatic = false, resolution = null) {

    if (action === "save" && readOnly) return
    const id = workspaceId.trim()
    const key = accessKey

    if (!validCredentials) {
      setCloudMessage(
        'Enter a valid workspace ID and an access key of 24–128 characters'
      )
      return
    }

    if (lock.current) return

    if (!navigator.onLine) {
      setCloudMessage(
        'Offline · Local workspace retained'
      )
      return
    }

    if (action === 'restore') {

      const confirmed = window.confirm(
        'Replace current workspace with the cloud copy? A local checkpoint will be saved first.'
      )

      if (!confirmed) return

      if (!checkpoint()) {
        setCloudMessage(
          'Unable to create backup. Restore cancelled.'
        )
        return
      }
    }

    if (action === 'save' && linked && conflict && !resolution) {
      setCloudMessage(
        'Conflict detected. Restore the latest cloud version first.'
      )
      return
    }

    if (action === 'save' && !linked) {

      const confirmed = window.confirm(
        'Create a new secure cloud workspace? Existing workspaces must be restored first.'
      )

      if (!confirmed) return
    }

    savingInBackground.current = automatic
    lock.current = true
    setBusy(true)

    try {

      let payload = resolution?.payload || payloadOf(state)
      let expectedVersion = resolution?.version ?? (linked ? sync.version : 0)
      let base = null
      try { base = resolution?.base || JSON.parse(sync?.signature || 'null') } catch {}
      let mergedSave = Boolean(resolution)

      const url =
        '/api/workspace/' + encodeURIComponent(id)

      const headers = {
        'X-Workspace-Key': key
      }

      // Verify before creating a new workspace
      if (action === 'save' && !linked) {

        const check = await fetch(url, {
          headers,
          cache: 'no-store'
        })

        if (check.status !== 404) {

          if (check.ok) {
            throw new Error(
              'Workspace already exists. Restore it first.'
            )
          }

          if (
            check.status === 401 ||
            check.status === 403
          ) {
            throw new Error(
              'Access denied. Incorrect key or protected legacy workspace.'
            )
          }

          throw new Error(
            'Unable to verify workspace'
          )
        }
      }

      let response = await fetch(
        url,

        action === 'save'
          ? {
              method: 'POST',

              headers: {
                ...headers,
                'Content-Type': 'application/json'
              },

              body: JSON.stringify({
                ...payload,
                version: expectedVersion,
                historyReason: resolution ? "merge" : recoveryReason.current ? "restore" : undefined
              })
            }
          : {
              headers,
              cache: 'no-store'
            }
      )

      let data = await response.json()

      // Unauthorized access protection
      if (
        response.status === 401 ||
        response.status === 403
      ) {
        pauseSync()

        setCloudMessage(
          'Access denied · Check your workspace ID and access key'
        )

        return
      }

      // Three-way merge, with bounded retries and server version checks.
      for (let attempt = 0; response.status === 409 && action === 'save' && linked && data.workspace && attempt < 3; attempt++) {
        const remote = cloudPayload(data.workspace)
        const plan = planMerge(base, payload, remote)
        if (plan.fields.length) {
          setMergeInfo({ ...plan, version: data.workspace.version })
          setChoices({})
          setConflict(true)
          pauseSync()
          setCloudMessage('Choose which values to keep')
          return
        }
        if (!mergedSave && !checkpoint()) throw new Error('Unable to save pre-merge checkpoint')
        mergedSave = true
        payload = plan.merged
        base = remote
        expectedVersion = data.workspace.version
        response = await fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, version: expectedVersion, historyReason: "merge" }) })
        data = await response.json()
      }
      if (response.status === 409) {
        setConflict(true)
        setMergeInfo(null)
        pauseSync()
        setCloudMessage('Cloud changed again · Local changes retained. Save a checkpoint and restore or retry.')
        return
      }

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Cloud request failed'
        )
      }

      const w = data.workspace

      if (
        !w ||
        !Number.isInteger(w.version) ||
        w.version < 0
      ) {
        throw new Error(
          'Invalid workspace version'
        )
      }

      // Restore secure cloud workspace
      if (action === 'restore') {

        const stage = stages.indexOf(w.stage)

        if (
          stage < 0 ||
          !tasks.includes(w.selectedTask) ||
          typeof w.projectName !== 'string' ||
          typeof w.draft !== 'string' ||
          !Number.isFinite(w.budget) ||
          !Number.isFinite(w.spent)
        ) {
          throw new Error(
            'Invalid cloud workspace'
          )
        }

        const restoredState = {
          workflow: normalizeWorkflow(w.workflow),
          title: w.projectName,
          draft: w.draft,
          budget: String(w.budget),
          spent: String(w.spent),
          stage,
          selected: w.selectedTask,
          page: ['Workspace', 'State history', 'Devices'].includes(w.context?.page) ? w.context.page : 'Workspace',
          context: { ...defaultContext, ...w.context }
        }

        rememberSync({
          id,
          accessKey: key,
          role: data.role || "owner",
          version: w.version,
          paused: false,
          signature: JSON.stringify(
            payloadOf(restoredState)
          )
        })

        update(restoredState)

        setCloudMessage(
          data.role === 'viewer' ? 'Viewer workspace restored · Read only' : 'Secure workspace restored · Auto-sync enabled'
        )

      } else {

        if (mergedSave) update(stateFromPayload(payload))
        rememberSync({
          id,
          accessKey: key,
          role: data.role || "owner",
          version: w.version,
          paused: false,
          signature: JSON.stringify(payload)
        })

        setCloudMessage(
          mergedSave ? 'Intelligent merge saved · Changes preserved' : automatic
            ? 'Automatically synchronized to secure cloud'
            : 'Secure workspace saved to cloud'
        )
      }

      recoveryReason.current = false
      setConflict(false)
      setMergeInfo(null)
      setPaused(false)

    } catch (error) {

      // Allow reconnection after network interruption
      if (!navigator.onLine || error instanceof TypeError) {
        setCloudMessage(
          'Connection interrupted · Pending changes retained'
        )
      } else {
        pauseSync()

        setCloudMessage(
          'Cloud error: ' +
          error.message +
          ' · Local workspace retained'
        )
      }

    } finally {

      lock.current = false
      savingInBackground.current = false
      setBusy(false)

    }
  }

  async function fetchHistory(create = false) {
    if (create && readOnly) return
    if (!linked || !online || (create && (pending || paused || conflict || busy))) return
    const request = ++historyRequest.current
    setHistoryBusy(true)
    setHistoryMessage('')
    try {
      const url = '/api/workspace/' + encodeURIComponent(workspaceId.trim()) + '/checkpoints'
      const headers = { 'X-Workspace-Key': accessKey }
      if (create) {
        const r = await fetch(url, {method:'POST', headers:{...headers,'Content-Type':'application/json'}, body:JSON.stringify({version:sync.version,description})})
        const d = await r.json()
        if (!r.ok || !d.success) throw new Error(d.message || 'Checkpoint failed')
      }
      const r = await fetch(url, {headers,cache:'no-store'})
      const d = await r.json()
      if (!r.ok || !d.success) throw new Error(d.message || 'History unavailable')
      if (request !== historyRequest.current) return
      setCloudHistory(d.checkpoints)
      if (create) { setDescription(''); setHistoryMessage('Cloud checkpoint saved') }
    } catch(e) { if (request === historyRequest.current) setHistoryMessage(e.message) }
    finally { if (request === historyRequest.current) setHistoryBusy(false) }
  }
  useEffect(() => {
    setCloudHistory([]); setHistoryMessage(''); setHistoryBusy(false)
    if (state.page === 'State history' && linked && online) fetchHistory()
    return () => { historyRequest.current++ }
  }, [state.page, workspaceId, accessKey, linked, online, sync?.version])

  function recoverCloudCheckpoint(item) {
    if (readOnly || !linked || !online || busy || conflict || paused || pending) return
    if (!window.confirm('Restore this historical snapshot as a new cloud version? Your current state will be backed up.')) return
    if (!checkpoint()) { setHistoryMessage('Local backup failed'); return }
    const p = cloudPayload(item.payload)
    recoveryReason.current = true
    update(stateFromPayload(p))
    setCloudMessage('Historical snapshot restored locally · Awaiting synchronization')
  }

  async function manageDevices(action = 'list', id = '') {
    if (!linked || !online) return
    setDeviceMessage(''); setGuestKey('')
    try {
      const url = '/api/workspace/' + encodeURIComponent(workspaceId.trim()) + '/devices'
      const headers = {'X-Workspace-Key':accessKey,'Content-Type':'application/json'}
      if (action !== 'list') {
        const r = await fetch(url + (action === 'revoke' ? '/' + id : ''), {headers,method:action === 'revoke' ? 'DELETE' : 'POST', ...(action === 'create' ? {body:JSON.stringify({label:guestLabel,role:guestRole})} : {})})
        const d = await r.json(); if (!r.ok) throw new Error(d.message || 'Action failed')
        if (d.key) setGuestKey(d.key)
      }
      const r = await fetch(url,{headers,cache:'no-store'}); const d = await r.json()
      if (!r.ok) throw new Error(d.message || 'Access denied')
      setDevices(d.devices)
    } catch(e) { setDeviceMessage(e.message) }
  }
  useEffect(()=>{ if (state.page === 'Devices' && linked && online) manageDevices() },[state.page,linked,online,workspaceId,accessKey])
  // Automatically synchronize after editing
  useEffect(() => {

    if (
      !online ||
      busy ||
      !linked ||
      !validCredentials ||
      !pending ||
      conflict ||
      paused
    ) return

    const timer = setTimeout(() => {
      cloud('save', true)
    }, 3000)

    return () => clearTimeout(timer)

  }, [
    signature,
    online,
    busy,
    pending,
    conflict,
    paused,
    workspaceId,
    accessKey,
    sync
  ])

  return (

    <div className="shell">

      {/* Sidebar */}

      <aside>

        <div className="brand">

          <Layers />

          <div>
            Continuum
            <small>STATESYNC WORKSPACE</small>
          </div>

        </div>

        <p className="navlabel">WORKSPACE</p>

        {[
          ['Workspace', LayoutDashboard],
          ['State history', History],
          ['Devices', Monitor]
        ].map(([name, Icon]) => (

          <button
            key={name}
            className={
              'nav ' +
              (state.page === name ? 'active' : '')
            }
            disabled={busy || Boolean(mergeInfo)}
            onClick={() => update({ page: name })}
          >

            <Icon size={19} />
            {name}

          </button>

        ))}

        <div className="asidefoot">

          <ShieldCheck size={20} />

          <div>
            Local + secure cloud
            <small>
              Protected cloud synchronization
            </small>
          </div>

        </div>

      </aside>

      {/* Main dashboard */}

      <main>

        <header>

          <span>
            Continuum / {state.page}
          </span>

          <span className={`status ${!saved ? 'warning' : !online ? 'offline' : 'ready'}`}>

            {online
              ? <Wifi size={16} />
              : <WifiOff size={16} />
            }

            {online ? 'Online' : 'Offline'}

            {' · '}

            {saved
              ? 'Saved locally'
              : 'Storage error'
            }

          </span>

        </header>

        <section className="content">
          <div className="notice">
  <div>
    <b>Persistent Offline Storage</b>
    <p>
      {offlineSaved
        ? 'IndexedDB backup saved successfully'
        : 'IndexedDB backup not yet confirmed'}
    </p>
  </div>
</div>

          <div className="heading">

            <div>

              <p className="eyebrow">
                YOUR WORK, UNINTERRUPTED
              </p>

              <h1>{state.page}</h1>

              <p className="muted">
                Pick up exactly where you left off.
              </p>

            </div>

            <button
              className="primary"
              onClick={checkpoint}
            >
              Save checkpoint
            </button>

          </div>

          {resume && <article className="resume-card">
            <h2><History size={20} /> Smart Resume Assistant</h2>
            <p>Saved editing context: {resume.context?.device || 'Unknown device'} · {resume.page}</p>
            <p className="muted">{resume.context?.activity || 'Workspace recovered'} · {stages[resume.stage]} · {resume.selected}</p>
            <p className="muted">Last focused field: {resume.context?.field || 'None'} · Section: {resume.context?.section || 'top'} · {resume.context?.at && resume.context.device ? new Date(resume.context.at).toLocaleString() : 'Time unavailable'}</p>
            <button className="primary" disabled={busy || Boolean(mergeInfo)} onClick={() => { setResumeRequest(state) }}>Resume current editing context</button>
          </article>}
          {/* Secure cloud workspace */}

          <article className="cloud-panel">

            <h2>
              <ShieldCheck size={20} />
              Secure cloud workspace
            </h2>

            <p className="muted">
              Your workspace is protected by a private
              access key.
            </p>

            <label>

              Workspace ID

              <input
                value={workspaceId}
                disabled={busy || Boolean(mergeInfo)}
                placeholder="Enter workspace ID"
                onChange={e => {
                  setWorkspaceId(e.target.value)
                  changeCredentials()
                }}
              />

            </label>

            <label>

              Workspace access key

              <input
                type={showKey ? 'text' : 'password'}
                value={accessKey}
                disabled={busy || Boolean(mergeInfo)}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Enter or generate an access key"
                onChange={e => {
                  setAccessKey(e.target.value)
                  changeCredentials()
                }}
              />

            </label>

            <div className="fields">

              <button
                disabled={busy || Boolean(mergeInfo)}
                onClick={createAccessKey}
              >
                <KeyRound size={16} />
                Generate access key
              </button>

              <button
                onClick={() => setShowKey(v => !v)}
              >
                {showKey
                  ? <EyeOff size={16} />
                  : <Eye size={16} />
                }

                {showKey ? 'Hide key' : 'Show key'}
              </button>

            </div>

            <p className="muted">
              Use the same workspace ID. Share only a dedicated guest key, never the owner key.
            </p>

            <div className="fields">

              <button
                className="primary"
                disabled={
                  !online ||
                  busy ||
                  readOnly || conflict ||
                  !validCredentials
                }
                onClick={() => cloud('save')}
              >
                <Cloud size={16} />
                Save to cloud
              </button>

              <button
                disabled={
                  !online ||
                  busy ||
                  !validCredentials
                }
                onClick={() => cloud('restore')}
              >
                Restore from cloud
              </button>

            </div>

            <p role="status" className={`sync-feedback ${conflict || paused ? 'warning' : !online ? 'offline' : busy || pending ? 'waiting' : linked ? 'ready' : 'neutral'}`}>

              {busy
                ? 'Synchronizing secure workspace…'
                : conflict
                  ? 'Conflict detected · Local changes protected'
                  : !online
                    ? 'Offline · Changes retained locally'
                    : paused
                      ? cloudMessage
                      : pending
                        ? 'Changes pending synchronization…'
                        : cloudMessage
              }

            </p>

            <p className="muted">

              Auto-sync: {
                linked
                  ? readOnly ? 'Read only' : conflict || paused
                    ? 'Paused'
                    : 'Enabled'
                  : 'Not connected'
              }

              {' · '}

              Cloud version: {
                linked ? sync.version : '—'
              }

            </p>

            {linked && (

              <p className="muted">
                <ShieldCheck size={16} />
                {paused || conflict ? 'Access key configured for linked workspace' : 'Access key verified for linked workspace'}
              </p>

            )}

            {linked && pending && (

              <p className="muted">
                Unsynchronized local changes
              </p>

            )}

            {/* Conflict warning */}

            {conflict && (

              <div className="notice conflict-notice">

                <div>

                  <b>Intelligent Conflict Resolution</b>
                  {mergeInfo ? <>
                    <p>Compatible changes are combined. Choose a value for each conflicting field.</p>
                    {mergeInfo.fields.map(field => <div key={field} style={{ margin: '12px 0' }}>
                      <b>{mergeFields[field]}</b>
                      {['local', 'remote'].map(side => <label key={side} style={{ display: 'block', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                        <input type="radio" name={'merge-' + field} style={{ width: 'auto' }} checked={choices[field] === side} disabled={busy} onChange={() => setChoices(c => ({ ...c, [field]: side }))} />
                        {side === 'local' ? ' Keep local: ' : ' Keep cloud: '}{field === "workflow" ? JSON.stringify(mergeInfo[side][field]) : String(mergeInfo[side][field])}
                      </label>)}
                    </div>)}
                    <button className="primary" disabled={busy || !online || !mergeInfo.fields.every(f => choices[f])} onClick={() => {
                      if (!checkpoint()) { setCloudMessage('Checkpoint failed'); return }
                      const payload = { ...mergeInfo.merged }
                      for (const f of mergeInfo.fields) payload[f] = mergeInfo[choices[f]][f]
                      if (payload.draft !== mergeInfo.local.draft || payload.projectName !== mergeInfo.local.projectName) payload.context = { ...payload.context, start: 0, end: 0 }
                      cloud('save', false, { payload, version: mergeInfo.version, base: mergeInfo.remote })
                    }}>Apply selected changes</button>
                  </> : <p>Local changes retained. Save a checkpoint before restoring the cloud version.</p>}
                  <button onClick={checkpoint}>Keep local checkpoint</button>
                </div>

              </div>

            )}

          </article>

          {/* Local recovery notification */}

          {restored && (

            <div className="notice">

              <CheckCircle2 size={21} />

              <div>

                <b>Local workspace restored</b>

                <p>
                  Your draft, selected task and workflow
                  stage are available.
                </p>

              </div>

            </div>

          )}

          {state.page === 'Workspace' ? (

            <>

              {/* Workspace metrics */}

              <div className="metrics">

                <article>

                  <small>WORKFLOW STAGE</small>

                  <strong>
                    {stages[state.stage]}
                  </strong>

                </article>

                <article>

                  <small>SELECTED TASK</small>

                  <strong>
                    {state.selected}
                  </strong>

                </article>

                <article>

                  <small>STATE STORAGE</small>

                  <strong>

                    {!saved
                      ? 'Error'
                      : linked &&
                        !pending &&
                        !conflict &&
                        !paused
                        ? 'Local + Cloud'
                        : 'Local'
                    }

                  </strong>

                </article>

              </div>

              <article className="workflow-recovery" data-resume-section="workflow">
                <h2><History size={20}/> Unfinished workflow recovery</h2>
                <p className="muted">{workflow.completed.length} of {workflowSteps.length} steps completed · {workflow.active ? 'Interrupted or in progress: ' + workflow.active : nextStep ? 'Next: ' + nextStep : 'Workflow complete'}</p>
                <progress max={workflowSteps.length} value={workflow.completed.length}/>
                {workflowSteps.map(step => <div className="history" key={step}><b>{step}</b><span>{workflow.completed.includes(step) ? 'Completed ✓' : workflow.active === step ? 'In progress' : 'Pending'}</span></div>)}
                <label>Unfinished workflow notes<textarea rows={3} maxLength={4000} value={workflow.notes} disabled={readOnly || busy || Boolean(mergeInfo)} onChange={e => update({workflow:{...workflow,notes:e.target.value}})}/></label>
                <div className="fields">
                  <button className="primary" disabled={readOnly || busy || Boolean(mergeInfo) || !nextStep || !!workflow.active} onClick={()=>update({workflow:{...workflow,active:nextStep}})}>Smart Continue</button>
                  <button disabled={readOnly || busy || Boolean(mergeInfo) || !workflow.active} onClick={()=>update({workflow:{...workflow,completed:workflowSteps.filter(s=>workflow.completed.includes(s)||s===workflow.active),active:null}})}>Complete current step</button>
                </div>
                <p className="muted">Progress and notes are saved locally and synchronized with the workspace. Completed steps are not repeated.</p>
              </article>
              <div className="columns">

                {/* Project editor */}

                <article data-resume-section="editor">

                  <h2>
                    <FileText size={20} />
                    Project editor
                  </h2>

                  <label>

                    Project name

                    <input
                      data-resume-field="title"
                        onFocus={captureField}
                        onSelect={captureField}
                        onClick={captureField}
                        onMouseUp={captureField}
                        onTouchEnd={captureField}
                        onKeyUp={captureField}
                        value={state.title}
                      disabled={readOnly || busy || Boolean(mergeInfo)}
                      onChange={e =>
                        update({
                          title: e.target.value
                        })
                      }
                    />

                  </label>

                  <label>

                    Unfinished draft

                    <textarea
                      rows="7"
                      placeholder="Start writing your project notes…"
                      data-resume-field="draft"
                        onFocus={captureField}
                        onSelect={captureField}
                        onClick={captureField}
                        onMouseUp={captureField}
                        onTouchEnd={captureField}
                        onKeyUp={captureField}
                        value={state.draft}
                      disabled={readOnly || busy || Boolean(mergeInfo)}
                      onChange={e =>
                        update({
                          draft: e.target.value
                        })
                      }
                    />

                  </label>

                  <p className="muted">

                    {state.draft.length} characters
                    · Automatically captured locally

                  </p>

                  <h2>Temporary calculation</h2>

                  <div className="fields">

                    <label>

                      Budget (₹)

                      <input
                        type="number"
                        data-resume-field="budget"
                        onFocus={captureField}
                        onSelect={captureField}
                        onClick={captureField}
                        onMouseUp={captureField}
                        onTouchEnd={captureField}
                        onKeyUp={captureField}
                        value={state.budget}
                        disabled={readOnly || busy || Boolean(mergeInfo)}
                        onChange={e =>
                          update({
                            budget: e.target.value
                          })
                        }
                      />

                    </label>

                    <label>

                      Spent (₹)

                      <input
                        type="number"
                        data-resume-field="spent"
                        onFocus={captureField}
                        onSelect={captureField}
                        onClick={captureField}
                        onMouseUp={captureField}
                        onTouchEnd={captureField}
                        onKeyUp={captureField}
                        value={state.spent}
                        disabled={readOnly || busy || Boolean(mergeInfo)}
                        onChange={e =>
                          update({
                            spent: e.target.value
                          })
                        }
                      />

                    </label>

                  </div>

                  <p className="remaining">

                    Remaining: <b>

                      ₹{(
                        Number(state.budget) -
                        Number(state.spent)
                      ).toLocaleString('en-IN')}

                    </b>

                  </p>

                </article>

                <div className="stack">

                  {/* Workflow progress */}

                  <article data-resume-section="workflow">

                    <h2>Workflow progress</h2>

                    {stages.map((stage, i) => (

                      <button
                        key={stage}
                        className={
                          'step ' +
                          (i === state.stage
                            ? 'chosen'
                            : '')
                        }
                        disabled={readOnly || busy || Boolean(mergeInfo)}
                        onClick={() =>
                          update({ stage: i })
                        }
                      >

                        <span>{i + 1}</span>

                        {stage}

                        {i === state.stage && (
                          <CheckCircle2 size={18} />
                        )}

                      </button>

                    ))}

                    <button
                      className="primary full"
                      disabled={
                        readOnly || busy || Boolean(mergeInfo) || state.stage === 3
                      }
                      onClick={() =>
                        update({
                          stage: state.stage + 1
                        })
                      }
                    >

                      Next stage
                      <ArrowRight size={16} />

                    </button>

                  </article>

                  {/* Selected component */}

                  <article data-resume-section="components">

                    <h2>Selected component</h2>

                    {tasks.map(task => (

                      <button
                        key={task}
                        className={
                          'step ' +
                          (state.selected === task
                            ? 'chosen'
                            : '')
                        }
                        disabled={readOnly || busy || Boolean(mergeInfo)}
                        onClick={() =>
                          update({
                            selected: task
                          })
                        }
                      >

                        {task}

                      </button>

                    ))}

                  </article>

                </div>

              </div>

            </>

          ) : state.page === 'State history' ? (

            /* State history */

            <div className="stack" data-resume-section="history">
            <article>
              <h2><Cloud size={20}/> Cloud checkpoints &amp; activity timeline</h2>
              <p className="muted">Last 30 cloud snapshots, including previous versions and manual recovery points.</p>
              <label>Checkpoint description<input maxLength={120} value={description} onChange={e=>setDescription(e.target.value)} placeholder="e.g. Before final testing"/></label>
              <div className="fields">
                <button className="primary" disabled={readOnly || !linked || !online || busy || pending || paused || conflict || historyBusy} onClick={()=>fetchHistory(true)}>Save cloud checkpoint</button>
                <button disabled={!linked || !online || historyBusy} onClick={()=>fetchHistory()}>Refresh timeline</button>
              </div>
              <p role="status" className="muted">{historyBusy ? 'Loading cloud history…' : historyMessage || (!linked ? 'Connect a secure workspace first.' : !online ? 'Cloud history requires a connection.' : pending ? 'Wait for synchronization before saving or restoring.' : '')}</p>
              {cloudHistory.map(item=><div className="history cloud-history" key={item.id}>
                <div><b>{item.description || item.reason}</b><p>Version {item.version} · {item.device} · {new Date(item.savedAt).toLocaleString()}</p><p>{item.payload.projectName} · {item.payload.stage} · {item.payload.selectedTask}</p></div>
                <button disabled={readOnly || !linked || !online || busy || pending || paused || conflict || historyBusy} onClick={()=>recoverCloudCheckpoint(item)}>Restore snapshot</button>
              </div>)}
              {!cloudHistory.length && <p className="muted">No cloud snapshots displayed.</p>}
            </article>
            <article>

              <h2><History size={20} /> Local checkpoints <span className="count">{history.length}</span></h2>

              {history.length === 0 ? (

                <p className="muted">
                  Save a checkpoint to create
                  a recovery point.
                </p>

              ) : history.map((item, i) => (

                <div className="history" key={i}>

                  <div>

                    <b>{item.title}</b>

                    <p>

                      {stages[item.stage]}

                      {' · '}

                      {new Date(
                        item.updated
                      ).toLocaleString()}

                    </p>

                  </div>

                  <button
                    disabled={readOnly || busy || Boolean(mergeInfo)}
                    onClick={() => {

                      if (
                        window.confirm(
                          'Restore this checkpoint? It may synchronize to the linked cloud workspace.'
                        )
                      ) {

                        update({
                          ...item,
                          page: 'Workspace'
                        })

                      }
                    }}
                  >
                    Restore
                  </button>

                </div>

              ))}

            </article>
            </div>

          ) : (

            /* Devices page */

            <article data-resume-section="devices">
              <h2><ShieldCheck size={20}/> Device access management</h2>
              <p>Your role: <b>{role || 'Not connected'}</b></p>
              {role === 'owner' && <><label>Device label<input value={guestLabel} maxLength={80} onChange={e=>setGuestLabel(e.target.value)} placeholder="Device B"/></label><label>Role<select value={guestRole} onChange={e=>setGuestRole(e.target.value)}><option value="editor">Editor</option><option value="viewer">Viewer</option></select></label><button className="primary" disabled={!online || !guestLabel.trim()} onClick={()=>manageDevices('create')}>Create guest key</button></>}
              {guestKey && <label>Copy this key privately now (shown once)<input readOnly value={guestKey}/></label>}
              <button disabled={!linked || !online} onClick={()=>manageDevices()}>Refresh access list</button>
              <p role="status">{deviceMessage}</p>
              {devices.map(d=><div className="history" key={d.id}><div><b>{d.label} · {d.role}</b><p>{d.revoked?'Revoked':'Active credential'} · {new Date(d.createdAt).toLocaleString()}</p></div>{role==='owner' && !d.revoked && <button onClick={()=>{if(window.confirm('Revoke this guest credential?')) manageDevices('revoke',d.id)}}>Revoke</button>}</div>)}
              <p className="muted">Credentials identify access grants, not physical devices. Revocation blocks cloud access, not previously downloaded data.</p>

              <h2>

                <Monitor size={20} />

                Current browser

              </h2>

              <p>
                This device stores its working state
                locally and automatically synchronizes
                changes to a linked secure cloud workspace.
              </p>

              <h2>

                <ShieldCheck size={20} />

                Secure device transfer

              </h2>

              <p>
                Open Continuum on another device.
                Enter the same workspace ID and a dedicated guest key,
                then select Restore from cloud.
              </p>

              <p>
                Connection: {
                  online ? 'Online' : 'Offline'
                }
              </p>

              <p>
                Workspace ID: {workspaceId}
              </p>

              <p>
                Access key: {
                  accessKey
                    ? 'Configured · Hidden'
                    : 'Not configured'
                }
              </p>

              <p>
                Cloud version: {
                  linked ? sync.version : 'Not connected'
                }
              </p>

              <p>
                Synchronization: {
                  conflict
                    ? 'Conflict detected'
                    : !linked
                      ? 'Not connected'
                      : paused
                        ? 'Paused'
                        : pending
                          ? 'Pending'
                          : 'Up to date'
                }
              </p>

            </article>

          )}

          <footer>

            <Clock size={15} />

            {state.updated
              ? 'Last change: ' +
                new Date(
                  state.updated
                ).toLocaleString()
              : 'No edits yet'
            }

            {' · '}

            Local + secure version-controlled cloud sync

          </footer>

        </section>

      </main>

    </div>

  )
}

/* ===== File: app.js ===== */
(() => {
  const $ = s => document.querySelector(s);

  let tasks = [];
  let editingId = null;
  let reminderTimers = {};

  function uid(){return 't_'+Math.random().toString(36).slice(2,9);}
  function save(){localStorage.setItem('study_planner_v2', JSON.stringify(tasks)); render(); scheduleReminders();}
  function load(){const s = localStorage.getItem('study_planner_v2'); tasks = s?JSON.parse(s):[];}

  function isoDate(d){ const y=d.getFullYear(),m=d.getMonth()+1,p=d.getDate(); return `${y}-${String(m).padStart(2,'0')}-${String(p).padStart(2,'0')}` }
  function colorFor(priority){ if(priority==='high') return '#ef4444'; if(priority==='medium') return '#f59e0b'; return '#10b981'; }
  function rgba(hex,alpha){ const c = hex.replace('#',''); const r=parseInt(c.substring(0,2),16), g=parseInt(c.substring(2,4),16), b=parseInt(c.substring(4,6),16); return `rgba(${r},${g},${b},${alpha})`; }
  function escapeHtml(s){ return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') }

  /* ----- Rendering ----- */
  function render(){ 
    renderList(); renderTimeline(); renderSummary(); renderToday(); renderProgress(); 
  }

  function renderList(){ 
    const container = $('#taskList'); 
    if(!container) return; 
    container.innerHTML=''; 
    tasks.sort((a,b)=>a.order - b.order); 

    tasks.forEach(t=>{
      const el = document.createElement('div'); 
      el.className='task-item'; 
      el.draggable=true; 
      el.dataset.id=t.id;
      el.innerHTML = `<div style="width:8px"><span class="dot" style="background:${colorFor(t.priority)}"></span></div>
          <div style="flex:1">
            <div class="title">${escapeHtml(t.title)}</div>
            <div class="meta">${t.subject||''} • ${t.date||'no date'} • ${t.est? t.est+'h':''}</div>
          </div>
          <div style="text-align:right"><div style="font-size:13px">${t.done? '✅':'○'}</div></div>`;

      // Drag and Drop
      el.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', t.id); e.currentTarget.classList.add('dragging'); });
      el.addEventListener('dragend', e => e.currentTarget.classList.remove('dragging'));
      el.addEventListener('dragover', e => e.preventDefault());
      el.addEventListener('drop', e => {
        e.preventDefault();
        const draggedId = e.dataTransfer.getData('text/plain');
        if(draggedId === t.id) return;
        const draggedIndex = tasks.findIndex(x=>x.id===draggedId);
        const targetIndex = tasks.findIndex(x=>x.id===t.id);
        const [moved] = tasks.splice(draggedIndex,1);
        tasks.splice(targetIndex,0,moved);
        tasks.forEach((x,i)=>x.order=i);
        save();
      });

      el.addEventListener('click',()=>openDetails(t.id));
      container.appendChild(el);
    }); 
  }

  function renderTimeline(){ 
    const tl = $('#timeline'); 
    if(!tl) return; 
    tl.innerHTML=''; 
    const start = new Date(); 
    start.setHours(0,0,0,0); 
    for(let i=0;i<7;i++){ 
      const d = new Date(start); 
      d.setDate(start.getDate()+i); 
      const dateKey = isoDate(d); 
      const dayEl = document.createElement('div'); 
      dayEl.className='day'; 
      const dayTasks = tasks.filter(t=>t.date===dateKey);
      const totalEst = dayTasks.reduce((acc,t)=>acc+t.est,0);
      dayEl.innerHTML = `<div style="font-weight:700">${d.toLocaleDateString(undefined,{weekday:'short'})}</div>
                         <div style="font-size:12px" class="muted">${d.getDate()}/${d.getMonth()+1} • ${totalEst}h</div>`; 
      dayTasks.forEach(t=>{ 
        const pill = document.createElement('span'); 
        pill.className='task-pill'; 
        pill.style.background = rgba(colorFor(t.priority),0.12); 
        pill.title = `${t.title} • ${t.est? t.est+'h':''}`;
        pill.textContent = t.title + (t.done? ' ✓':''); 
        dayEl.appendChild(pill); 
      }); 
      tl.appendChild(dayEl); 
    } 
  }

  function renderSummary(){ 
    const total = tasks.length; 
    const done = tasks.filter(t=>t.done).length; 
    const el = $('#summary'); 
    if(el) el.textContent = `${done}/${total} done`; 
  }

  function renderToday(){ 
    const today = isoDate(new Date()); 
    const list = $('#todayList'); 
    if(!list) return; 
    list.innerHTML=''; 
    tasks.filter(t=>t.date===today).forEach(t=>{ 
      const el = document.createElement('div'); 
      el.className='task-item'; 
      el.innerHTML = `<div><div class="title">${escapeHtml(t.title)}</div><div class="meta">${t.subject||''} • ${t.est? t.est+'h':''}</div></div>
          <button class="btn" data-action="toggle" data-id="${t.id}">${t.done? 'Mark undone':'Mark done'}</button>`; 
      list.appendChild(el); 
    }); 
  }

  function renderProgress(){ 
    const total = tasks.length; 
    const el = $('#overallProgress'); 
    if(!el) return; 
    if(total===0){ el.style.width='0%'; return } 
    const sum = tasks.reduce((acc,t)=>acc + (t.done?100:(t.progress||0)),0); 
    const pct = Math.round(sum / total); 
    el.style.width = pct + '%'; 
  }

  /* ----- CRUD ----- */
  function addTask(data){ 
    const t = Object.assign({id:uid(),title:'Untitled',subject:'',date:'',priority:'medium',est:0,notes:'',rem:0,done:false,progress:0,order: tasks.length}, data); 
    tasks.push(t); 
    save(); 
  }
  function updateTask(id, payload){ const t = tasks.find(x=>x.id===id); if(!t) return; Object.assign(t,payload); save(); }
  function deleteTaskId(id){ 
    tasks = tasks.filter(x=>x.id!==id); 
    if(reminderTimers[id]){ clearTimeout(reminderTimers[id]); delete reminderTimers[id]; }
    save(); 
  }
  function toggleDone(id){ const t = tasks.find(x=>x.id===id); if(t) t.done = !t.done; save(); }

  /* ----- Details ----- */
  function openDetails(id){ 
    editingId = id; 
    const t = tasks.find(x=>x.id===id); 
    if(!t) return; 
    const box = $('#detailBox'); 
    if(!box) return; 
    box.innerHTML = `<div style="font-weight:700">${escapeHtml(t.title)}</div>
        <div class="muted">${t.subject||'—'} • ${t.date||'no date'}</div>
        <div style="margin-top:8px">Notes: ${escapeHtml(t.notes||'No notes')}</div>
        <div style="margin-top:8px;display:flex;gap:8px">
          <button class="btn" data-action="toggle" data-id="${id}">${t.done? 'Mark undone':'Mark done'}</button>
          <button class="btn" data-action="delete" data-id="${id}" style="color:#ef4444">Delete</button>
        </div>`; 
  }

  /* ----- Notifications ----- */
  function requestNotify(){ 
    if(!('Notification' in window)){ alert('Notifications not supported.');return } 
    Notification.requestPermission().then(p=>{ if(p==='granted') alert('Notifications enabled — keep tab open for reminders.'); }); 
  }

  function scheduleReminders(){
    if(Notification.permission!=='granted') return;
    Object.values(reminderTimers).forEach(clearTimeout);
    reminderTimers = {};
    const now = Date.now();
    tasks.forEach(t=>{
      if(!t.date || t.done) return;
      const taskTime = new Date(t.date).setHours(9,0,0,0); // default 9AM
      const delay = taskTime - now;
      if(delay>0){
        reminderTimers[t.id] = setTimeout(()=>{
          new Notification('Task Reminder', {body: t.title});
        }, delay);
      }
    });
  }

  /* ----- Import / Export ----- */
  function exportJSON(){ 
    const data = JSON.stringify(tasks,null,2); 
    const blob = new Blob([data],{type:'application/json'}); 
    const url = URL.createObjectURL(blob); 
    const a = document.createElement('a'); 
    a.href=url; 
    a.download='study_planner_export.json'; 
    a.click(); 
    URL.revokeObjectURL(url); 
  }

  function importJSON(file){ 
    const reader = new FileReader(); 
    reader.onload = e=>{ 
      try{ 
        const parsed = JSON.parse(e.target.result); 
        if(Array.isArray(parsed)){ tasks = parsed; tasks.forEach((x,i)=>x.order=i); save(); alert('Imported tasks.'); } 
        else alert('Invalid file.'); 
      }catch(err){alert('Could not parse file.')} 
    }; 
    reader.readAsText(file); 
  }

  /* ----- Event Binding ----- */
  function bind(){ 
    const qaAdd = $('#qa-add'); 
    if(qaAdd) qaAdd.addEventListener('click', ()=>{ 
      const title = $('#qa-title').value.trim(); 
      if(!title){ alert('Add a title'); return } 
      addTask({title,subject:'',date:$('#qa-date').value||'',priority:$('#qa-priority').value,est: Number($('#qa-est').value)||0}); 
      $('#qa-title').value=''; $('#qa-date').value=''; $('#qa-est').value=''; 
    });

    $('#notifyPerm')?.addEventListener('click', requestNotify);
    $('#exportBtn')?.addEventListener('click', exportJSON);
    $('#importBtn')?.addEventListener('click', ()=>$('#fileInput').click());
    $('#fileInput')?.addEventListener('change', e=>{ const f=e.target.files[0]; if(f) importJSON(f); e.target.value=null });

    document.addEventListener('click', ev=>{
      const btn = ev.target.closest('button'); 
      if(!btn) return; 
      const action = btn.dataset?.action; 
      const id = btn.dataset?.id; 
      if(!action) return; 
      if(action==='toggle') toggleDone(id); 
      if(action==='delete') deleteTaskId(id);
    });
  }

  
  /* ----- Notes ----- */

  




  /* ----- Init ----- */
  document.addEventListener('DOMContentLoaded', ()=>{ 
    load(); 
    bind(); 
    render(); 
    if(tasks.length===0){ 
      addTask({title:'Read Signals & Systems chapter 3',subject:'Signals',date:isoDate(new Date()),priority:'high',est:2,notes:'Focus on convolution'}); 
      addTask({title:'Practice Smith chart',subject:'Microwave',date:isoDate(new Date(Date.now()+24*3600*1000)),priority:'medium',est:1}); 
      save(); 
    } 
    scheduleReminders();
  });

})();
el.draggable = true;
el.addEventListener('dragstart', e => {
  e.dataTransfer.setData('text/plain', t.id);
  e.currentTarget.classList.add('dragging');
});
el.addEventListener('dragend', e => e.currentTarget.classList.remove('dragging'));
el.addEventListener('dragover', e => e.preventDefault()); // Allow drop
el.addEventListener('drop', e => {
  e.preventDefault();
  const draggedId = e.dataTransfer.getData('text/plain');
  if(draggedId === t.id) return;

  const draggedIndex = tasks.findIndex(x=>x.id===draggedId);
  const targetIndex = tasks.findIndex(x=>x.id===t.id);

  // Remove dragged task
  const [moved] = tasks.splice(draggedIndex,1);
  // Insert before target task
  tasks.splice(targetIndex,0,moved);

  // Update order for persistence
  tasks.forEach((x,i)=>x.order=i);
  save(); // re-render list and save order
});
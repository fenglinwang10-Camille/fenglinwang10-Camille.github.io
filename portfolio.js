const menu=document.querySelector('#menu'),sections=document.querySelector('#sections')
function toggleMenu(show){sections.classList.toggle('open',show);menu.setAttribute('aria-expanded',String(show))}
menu.onclick=()=>toggleMenu(!sections.classList.contains('open'))
document.addEventListener('click',e=>{if(!menu.contains(e.target))toggleMenu(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggleMenu(false)})
const more=document.querySelector('#moreWork'),buttons=document.querySelectorAll('[data-cat]')
function filter(cat,expanded=false){
 buttons.forEach(b=>b.setAttribute('aria-pressed',String(cat===b.dataset.cat)))
 more.hidden=cat!=='all'
 more.setAttribute('aria-expanded',String(expanded))
 more.querySelector('.en').textContent=expanded?'Show fewer ↑':'More projects ↓'
 more.querySelector('.zh').textContent=expanded?'收起项目 ↑':'更多项目 ↓'
 const tags={datamotion:['ai','da'],rival:['ai'],email:['da'],rfm:['da'],eeg:['ml'],llm:['ml','ai']}
 document.querySelectorAll('#work .pc').forEach(el=>{
 const id=el.id.slice(2)
 el.hidden=cat==='all'?!expanded&&['eeg'].includes(id):!tags[id].includes(cat)
 })
 document.querySelector('#work .more').hidden=cat!=='all'||!expanded
}
buttons.forEach(b=>b.onclick=()=>filter(b.dataset.cat))
more.onclick=()=>filter('all',more.getAttribute('aria-expanded')!=='true')
function reveal(){filter('all',/^#p-(eeg|risk|skatrix)$/.test(location.hash))}
reveal()
addEventListener('hashchange',()=>{if(location.hash.startsWith('#p-'))reveal()})

const clip=document.querySelector('.flag video')
if(matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches){
 let hover=false
 clip.addEventListener('pointerenter',()=>{if(clip.paused){hover=true;clip.play().catch(()=>{})}})
 clip.addEventListener('pointerdown',()=>hover=false)
 clip.addEventListener('pointerleave',()=>{if(hover)clip.pause();hover=false})
}

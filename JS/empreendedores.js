function toggleMenu() { 
    document.getElementById('navList').classList.toggle('active'); 
}
  document.querySelectorAll('.nav-list a').forEach(l => l.addEventListener('click', () => document.getElementById('navList').classList.remove('active')));
  const obs = new IntersectionObserver(entries => entries.forEach(e => { 
    if (e.isIntersecting) e.target.classList.add('visible'); 
  }), 
    { threshold: 0.1 });
  document.querySelectorAll('.reveal').forEach(el => obs.observe(el));
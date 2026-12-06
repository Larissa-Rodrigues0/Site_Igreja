function toggleMenu() {
    document.getElementById('navList').classList.toggle('active');
  }
 
  document.querySelectorAll('.nav-list a').forEach(link => {
    link.addEventListener('click', () => {
      document.getElementById('navList').classList.remove('active');
    });
  });
 
  // Reveal on scroll
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
 
        // Anima contador e barra quando a seção fica visível
        if (e.target.id === 'familias' || e.target.closest('#familias')) {
          animarContador();
          
        }
      }
    });
  }, { threshold: 0.05 });
 
  document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
 
  // Observer específico para a seção de famílias
  const secFamilias = document.getElementById('familias');
  if (secFamilias) {
    const obsF = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        animarContador();
        
      }
    }, { threshold: 0.2 });
    obsF.observe(secFamilias);
  }
 
  function animarContador() {

    const el = document.getElementById("contador");
    const barra = document.getElementById("barraFill");
    const progresso = document.querySelector(".progresso-wrap");

    const familias = Number(progresso.dataset.familias);
    const meta = Number(progresso.dataset.meta);

    document.getElementById("textoProgresso").textContent = `${familias} / ${meta}`;
    document.getElementById("textoMeta").textContent = `Meta: ${meta}`;

    let atual = 0;

    const duracao = 1800;
    const passo = duracao / familias;

    const timer = setInterval(() => {

        atual++;

        el.textContent = atual;

        barra.style.width = `${(atual / meta) * 100}%`;

        if (atual >= familias) {
            clearInterval(timer);
        }

    }, passo);

}

const toast = message => { const node = document.getElementById('toast'); node.textContent = message; node.classList.add('show'); setTimeout(() => node.classList.remove('show'), 3600); };
// Reveal public-page content once as it enters the viewport. Content stays
// visible by default, including when JavaScript or animation is unavailable.
(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion.matches || !('IntersectionObserver' in window) ||
        typeof Element.prototype.animate !== 'function') return;

    const targets = new Set();
    document.querySelectorAll('main > section:not(:first-child)').forEach(section => {
        const container = section.querySelector(':scope > .container') || section;
        Array.from(container.children).forEach(block => {
            // Let cards in a grid arrive individually instead of moving a
            // potentially screen-height section as one large panel.
            if (window.getComputedStyle(block).display === 'grid') {
                Array.from(block.children).forEach(card => targets.add(card));
            } else {
                targets.add(block);
            }
        });
    });

    const active = new Map();
    const observer = new IntersectionObserver(entries => {
        let stagger = 0;
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const element = entry.target;
            observer.unobserve(element);
            // A focus or anchor jump should show its destination immediately.
            if (element.contains(document.activeElement) ||
                element.matches(':target') || element.querySelector(':target')) return;
            const animation = element.animate([
                { opacity: 0, translate: '0 72px' },
                { opacity: 0.35, translate: '0 32px', offset: 0.4 },
                { opacity: 1, translate: '0 0' }
            ], {
                duration: 1100,
                delay: Math.min(stagger++ * 140, 420),
                easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)',
                fill: 'backwards'
            });
            active.set(element, animation);
            animation.onfinish = animation.oncancel = () => active.delete(element);
        });
    }, { threshold: 0, rootMargin: '0px 0px 0px 0px' });

    targets.forEach(element => {
        // Leave the initial viewport and restored scroll position immediately
        // readable; only upcoming content needs an entrance animation.
        if (element.getBoundingClientRect().top >= window.innerHeight) {
            observer.observe(element);
        }
    });

    document.addEventListener('focusin', event => {
        active.forEach((animation, element) => {
            if (element.contains(event.target)) animation.cancel();
        });
    });
    window.addEventListener('hashchange', () => {
        active.forEach(animation => animation.cancel());
    });
    reducedMotion.addEventListener('change', event => {
        if (!event.matches) return;
        observer.disconnect();
        active.forEach(animation => animation.cancel());
    });
    window.addEventListener('beforeprint', () => {
        active.forEach(animation => animation.cancel());
    });
})();
const backToTop = document.getElementById('backToTop');
window.addEventListener('scroll', () => backToTop.classList.toggle('visible', window.scrollY > 500));
backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
const menuButton = document.querySelector('.menu-btn');
const navigation = document.querySelector('.nav-links');
const setMenuOpen = open => {
    navigation.classList.toggle('open', open);
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
};
menuButton.addEventListener('click', () => setMenuOpen(!navigation.classList.contains('open')));
document.querySelectorAll('.nav-links a').forEach(link => link.addEventListener('click', () => setMenuOpen(false)));
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && navigation.classList.contains('open')) {
        setMenuOpen(false);
        menuButton.focus();
    }
});
document.querySelectorAll('.faq').forEach((faq, index) => {
    const button = faq.querySelector('button');
    const answer = faq.querySelector('p');
    answer.id = `faq-answer-${index}`;
    button.setAttribute('aria-controls', answer.id);
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => {
        const open = faq.classList.toggle('open');
        button.setAttribute('aria-expanded', String(open));
    });
});
document.querySelectorAll('.password-toggle').forEach(toggle => toggle.addEventListener('click', () => { const input = toggle.parentElement.querySelector('input'); const visible = input.type === 'text'; input.type = visible ? 'password' : 'text'; toggle.setAttribute('aria-label', visible ? 'Show password' : 'Hide password'); toggle.setAttribute('aria-pressed', String(!visible)); }));
const formValue = (form, selector) => form.querySelector(selector)?.value.trim() || '';
const submitRequest = async (form, endpoint, payload, successMessage, onSuccess) => { const button = form.querySelector('button[type="submit"]'); if (button) button.disabled = true; try { const response = await fetch(endpoint, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) }); const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Unable to send request'); form.reset(); if (form.id === 'vendorForm' && typeof updateServiceFields === 'function') updateServiceFields(); if (onSuccess) onSuccess(result); toast(successMessage); } catch (error) { toast(error.message); } finally { if (button) button.disabled = false; } };

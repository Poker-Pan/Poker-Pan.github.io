import { mountVisitorCounter } from './visitor-counter.mjs?v=2';

const endpoint = document.querySelector('meta[name="visitor-counter-endpoint"]');
if (endpoint && ['http:', 'https:'].includes(window.location.protocol)) {
  mountVisitorCounter({
    root: document.documentElement,
    endpoint: endpoint.content.trim(),
    recordOnMount: true
  });
}

import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { testConnection } from './lib/firebase.ts';
import './index.css';

// Protect React DOM reconciliation when external tools (e.g. Google Translate) wrap text nodes in <font>
if (typeof Node === 'function' && Node.prototype) {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(child: T): T {
    if (child.parentNode !== this) {
      if (child.parentNode && this.contains(child)) {
        const actualParent = child.parentNode;
        originalRemoveChild.apply(actualParent, [child]);
        if (
          actualParent instanceof HTMLElement &&
          actualParent.tagName === 'FONT' &&
          actualParent.childNodes.length === 0 &&
          actualParent.parentNode === this
        ) {
          originalRemoveChild.apply(this, [actualParent]);
        }
      }
      return child;
    }
    return originalRemoveChild.apply(this, [child]) as T;
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(
    newNode: T,
    referenceNode: Node | null
  ): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      let ancestor: Node | null = referenceNode.parentNode;
      while (ancestor && ancestor.parentNode !== this) {
        ancestor = ancestor.parentNode;
      }
      return originalInsertBefore.apply(this, [newNode, ancestor]) as T;
    }
    return originalInsertBefore.apply(this, [newNode, referenceNode]) as T;
  };
}

// Google Maps Platform Tier 1 quota defense (module root before React render)
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
const origError = console.error;
console.error = (...args: unknown[]) => {
  origError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

void testConnection();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);

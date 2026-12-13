/**
 * Audit de sécurité (lot L4, securi-bot) : en-têtes HTTP servis par le build de production
 * et refus propre d'un PDF hors limites dans l'interface.
 */
import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { PAGES_MAX } from '../../lib/extraction/chargerPdf';
import { MESSAGES } from '../../lib/messages';

test.describe('en-têtes de sécurité (build de production)', () => {
  for (const chemin of ['/', '/pdf.worker.min.mjs', '/fonts/Arimo-Regular.ttf']) {
    test(`en-têtes posés sur ${chemin}`, async ({ request }) => {
      const reponse = await request.get(chemin);
      expect(reponse.ok()).toBe(true);
      const enTetes = reponse.headers();
      const csp = enTetes['content-security-policy'] ?? '';
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("worker-src 'self'");
      expect(csp).not.toContain('unsafe-eval');
      expect(csp).not.toMatch(/https?:/);
      expect(enTetes['x-content-type-options']).toBe('nosniff');
      expect(enTetes['referrer-policy']).toBe('no-referrer');
      expect(enTetes['x-frame-options']).toBe('DENY');
      expect(enTetes['strict-transport-security']).toMatch(/max-age=\d+/);
      expect(enTetes['x-powered-by']).toBeUndefined();
    });
  }
});

test(`PDF de plus de ${PAGES_MAX} pages : refus propre, sans erreur console`, async ({ page }) => {
  const erreurs: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') erreurs.push(m.text());
  });
  page.on('pageerror', (e) => erreurs.push(e.message));

  const doc = await PDFDocument.create();
  const police = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= PAGES_MAX + 1; i++) {
    doc.addPage([842, 595]).drawText(`Page ${i}`, { x: 50, y: 500, size: 10, font: police });
  }
  const octets = Buffer.from(await doc.save());

  await page.goto('/ecarts');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'enorme.pdf',
    mimeType: 'application/pdf',
    buffer: octets,
  });
  await expect(page.getByRole('heading', { name: 'Fichier refusé' })).toBeVisible();
  await expect(page.getByText(MESSAGES.tropDePages)).toBeVisible();
  expect(erreurs).toEqual([]);
});

'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { pdfPageMaxBytes } from '../lib/model';
import { Alert, message } from './common';
import { SlideImage } from './game-display';

const maxPdfBytes = 25 * 1024 * 1024;

async function encodePage(canvas: HTMLCanvasElement) {
  for (const quality of [0.9, 0.75, 0.55, 0.35]) {
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (jpeg && jpeg.size <= pdfPageMaxBytes) return jpeg;
  }
  throw new Error('This PDF page is too detailed to attach as an image.');
}

export function PdfSlideImage({ image, busy, onUpload, onRemove }: {
  image: string;
  busy: boolean;
  onUpload: (jpeg: Blob) => Promise<void>;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [rendered, setRendered] = useState<{ pdf: PDFDocumentProxy; page: number; jpeg: Blob; url: string }>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const preview = rendered?.pdf === pdf && rendered?.page === page ? rendered : undefined;

  useEffect(() => {
    if (!file) return;
    let disposed = false;
    let task: PDFDocumentLoadingTask | undefined;
    async function open(selected: File) {
      const [renderer, data] = await Promise.all([import('pdfjs-dist'), selected.arrayBuffer()]);
      if (disposed) return;
      const assets = `/pdfjs/${renderer.version}/`;
      renderer.GlobalWorkerOptions.workerSrc = assets + 'pdf.worker.min.mjs';
      task = renderer.getDocument({
        data,
        cMapUrl: assets + 'cmaps/',
        iccUrl: assets + 'iccs/',
        standardFontDataUrl: assets + 'standard_fonts/',
        wasmUrl: assets + 'wasm/',
        enableXfa: false,
      });
      const opened = await task.promise;
      if (!disposed) setPdf(opened);
    }
    void open(file).catch((reason) => {
      if (disposed) return;
      setStatus('');
      setError(reason?.name === 'PasswordException' ? 'Choose a PDF that opens without a password.' : 'This PDF could not be opened.');
    });
    return () => {
      disposed = true;
      void task?.destroy().catch(() => undefined);
    };
  }, [file]);

  useEffect(() => {
    if (!pdf || !Number.isInteger(page) || page < 1 || page > pdf.numPages) return;
    let disposed = false;
    let task: RenderTask | undefined;
    let url: string | undefined;
    async function render(document: PDFDocumentProxy) {
      const selected = await document.getPage(page);
      if (disposed) return;
      const size = selected.getViewport({ scale: 1 });
      const viewport = selected.getViewport({ scale: 1800 / Math.max(size.width, size.height) });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      task = selected.render({ canvas, viewport, background: '#fff' });
      await task.promise;
      if (disposed) return;
      const jpeg = await encodePage(canvas);
      if (disposed) return;
      url = URL.createObjectURL(jpeg);
      setRendered({ pdf: document, page, jpeg, url });
      setStatus('');
    }
    void render(pdf).catch((reason) => {
      if (disposed) return;
      setStatus('');
      setError(message(reason));
    });
    return () => {
      disposed = true;
      task?.cancel();
      if (url) URL.revokeObjectURL(url);
    };
  }, [pdf, page]);

  async function attach() {
    if (!preview || busy) return;
    setError('');
    setStatus('Uploading PDF page…');
    try {
      await onUpload(preview.jpeg);
      setPdf(undefined);
      setFile(undefined);
      setRendered(undefined);
      setPage(1);
      if (input.current) input.current.value = '';
      setStatus('PDF page added to the slide.');
    } catch (reason) {
      setStatus('');
      setError(message(reason));
    }
  }

  return <div className="pdf-slide-image">
    <label>
      <span>Upload PDF for slide image</span>
      <input ref={input} type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => {
        const selected = event.currentTarget.files?.[0];
        setPdf(undefined);
        setFile(undefined);
        setRendered(undefined);
        setPage(1);
        setError('');
        setStatus('');
        if (!selected) return;
        if (selected.size > maxPdfBytes) {
          event.currentTarget.value = '';
          setError('Choose a PDF smaller than 25 MB.');
          return;
        }
        setStatus('Opening PDF…');
        setFile(selected);
      }} />
    </label>
    {pdf && <div className="actions pdf-page-controls">
      <label><span>PDF page (1–{pdf.numPages})</span>
        <input type="number" value={page || ''} min={1} max={pdf.numPages} disabled={busy} onChange={(event) => {
          const value = event.currentTarget.valueAsNumber;
          setPage(value);
          setError('');
          setStatus(Number.isInteger(value) && value >= 1 && value <= pdf.numPages ? 'Rendering page…' : '');
        }} />
      </label>
      <button type="button" className="button small primary" disabled={!preview || busy} onClick={() => void attach()}>Use PDF page</button>
    </div>}
    {preview && <img className="pdf-page-thumbnail" src={preview.url} alt={`Preview of PDF page ${page}`} />}
    <span className="help muted" role="status">{status}</span>
    <Alert>{error}</Alert>
    {image && <div className="pdf-attached">
      <SlideImage image={image} alt="Current slide image" />
      <button className="button small outline" type="button" disabled={busy} onClick={onRemove}>Remove slide image</button>
    </div>}
  </div>;
}

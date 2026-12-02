import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type KnowledgeDocument, type KnowledgeDocumentDetail, type Tenant } from '../api'
import { Drawer, ErrorNotice, Field, Section, formatDate } from '../components/ui'

const ACCEPT = '.pdf,.docx,.txt,.md,.csv,.html,.htm'

interface Upload {
  name: string
  state: 'uploading' | 'done' | 'error'
  message?: string
}

export function KnowledgeTab({ tenant, onChanged }: { tenant: Tenant; onChanged: () => void }) {
  const [documents, setDocuments] = useState<KnowledgeDocument[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [uploads, setUploads] = useState<Upload[]>([])
  const [over, setOver] = useState(false)
  const [viewing, setViewing] = useState<KnowledgeDocumentDetail | null>(null)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [savingText, setSavingText] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      setDocuments(await api.documents(tenant.id))
    } catch (e) {
      setError(e)
    }
  }, [tenant.id])

  useEffect(() => {
    setDocuments(null)
    setUploads([])
    load()
  }, [load])

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files)
    setUploads(list.map((f) => ({ name: f.name, state: 'uploading' })))
    // Uno a la vez: el nivel gratuito del proveedor de IA limita las peticiones por minuto.
    for (const file of list) {
      try {
        const doc = await api.uploadFile(tenant.id, file)
        setUploads((u) =>
          u.map((x) => (x.name === file.name ? { ...x, state: 'done', message: `${doc.chunkCount} fragmentos` } : x)),
        )
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Error'
        setUploads((u) => u.map((x) => (x.name === file.name ? { ...x, state: 'error', message } : x)))
      }
    }
    await load()
    onChanged()
  }

  async function addText(e: React.FormEvent) {
    e.preventDefault()
    setSavingText(true)
    setError(null)
    try {
      await api.addText(tenant.id, title.trim(), text)
      setTitle('')
      setText('')
      await load()
      onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setSavingText(false)
    }
  }

  async function remove(doc: KnowledgeDocument) {
    if (!window.confirm(`¿Borrar "${doc.title}"? El asistente dejará de usar esta información.`)) return
    try {
      await api.deleteDocument(tenant.id, doc.id)
      await load()
      onChanged()
    } catch (e) {
      setError(e)
    }
  }

  async function view(doc: KnowledgeDocument) {
    try {
      setViewing(await api.document(tenant.id, doc.id))
    } catch (e) {
      setError(e)
    }
  }

  return (
    <div>
      <Section
        title="Subir archivos"
        description="Manuales, preguntas frecuentes, políticas, catálogos. El asistente responde solo con lo que esté aquí."
      >
        <label
          className="dropzone"
          data-over={over}
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files)
          }}
        >
          <strong>Arrastra archivos aquí o haz clic para elegirlos</strong>
          <span className="hint">PDF, Word (.docx), texto, Markdown, CSV o HTML · hasta 10 MB cada uno</span>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files?.length) uploadFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
        {uploads.length > 0 && (
          <div className="progress-list" aria-live="polite">
            {uploads.map((u) => (
              <div key={u.name} className={`notice ${u.state === 'error' ? 'error' : u.state === 'done' ? 'success' : ''}`}>
                <strong>{u.name}</strong>
                {': '}
                {u.state === 'uploading' ? 'leyendo y procesando…' : u.state === 'done' ? `listo, ${u.message}` : u.message}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Pegar texto" description="Para respuestas cortas que no están en ningún documento.">
        <form onSubmit={addText} className="section-body">
          <Field label="Título">
            {(id) => (
              <input id={id} type="text" value={title} required onChange={(e) => setTitle(e.target.value)} placeholder="Ej: Horarios de atención" />
            )}
          </Field>
          <Field label="Contenido">
            {(id) => (
              <textarea id={id} rows={6} value={text} required onChange={(e) => setText(e.target.value)} />
            )}
          </Field>
          <div>
            <button className="button primary" disabled={savingText || !title.trim() || !text.trim()}>
              {savingText ? 'Agregando…' : 'Agregar al conocimiento'}
            </button>
          </div>
        </form>
      </Section>

      <Section title="Lo que sabe el asistente" description="Cada documento se divide en fragmentos; el asistente busca los más relevantes para cada pregunta.">
        <ErrorNotice error={error} />
        {documents === null ? (
          <p className="hint">Cargando…</p>
        ) : documents.length === 0 ? (
          <div className="empty">
            <strong>Todavía no hay documentos</strong>
            Sin documentos, el asistente responderá que no tiene esa información y ofrecerá pasar con una persona.
          </div>
        ) : (
          <div className="rows">
            {documents.map((doc) => (
              <div className="data-row" key={doc.id}>
                <div>
                  <div className="title">{doc.title}</div>
                  <div className="meta">
                    {doc.chunkCount} {doc.chunkCount === 1 ? 'fragmento' : 'fragmentos'}
                    {doc.source && doc.source !== doc.title ? `, de ${doc.source}` : ''}, {formatDate(doc.createdAt)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="button ghost" onClick={() => view(doc)}>
                    Ver contenido
                  </button>
                  <button className="button ghost danger" onClick={() => remove(doc)}>
                    Borrar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      {viewing && (
        <Drawer title={viewing.document.title} onClose={() => setViewing(null)}>
          <div className="drawer-body">
            <p className="hint">Así quedó el texto que el asistente puede consultar. Si algo se leyó mal, corrige el archivo y vuelve a subirlo.</p>
            {viewing.chunks.map((chunk) => (
              <div className="chunk" key={chunk.index}>
                <span className="label">Fragmento {chunk.index + 1}</span>
                {chunk.content}
              </div>
            ))}
          </div>
        </Drawer>
      )}
    </div>
  )
}

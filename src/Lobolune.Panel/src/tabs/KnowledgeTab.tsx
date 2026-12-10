import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2Icon, CircleAlertIcon, EyeIcon, FileTextIcon, Loader2Icon, PencilIcon, Trash2Icon, UploadIcon } from 'lucide-react'
import { toast } from 'sonner'
import { api, type KnowledgeDocument, type KnowledgeDocumentDetail, type Tenant } from '@/api'
import { EmptyState, ErrorNotice, Field, Loading, Section, formatDate } from '@/components/common'
import { useConfirm } from '@/components/confirm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

const ACCEPT = '.pdf,.docx,.txt,.md,.csv,.html,.htm'

interface Upload {
  name: string
  state: 'uploading' | 'done' | 'error'
  message?: string
}

export function KnowledgeTab({ tenant, onChanged }: { tenant: Tenant; onChanged: () => void }) {
  const confirm = useConfirm()
  const [documents, setDocuments] = useState<KnowledgeDocument[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [uploads, setUploads] = useState<Upload[]>([])
  const [over, setOver] = useState(false)
  const [viewing, setViewing] = useState<KnowledgeDocumentDetail | null>(null)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [savingText, setSavingText] = useState(false)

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
        setUploads((u) => u.map((x) => (x.name === file.name ? { ...x, state: 'done', message: `${doc.chunkCount} fragmentos` } : x)))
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
    const ok = await confirm({
      title: `¿Borrar "${doc.title}"?`,
      description: 'El asistente dejará de usar esta información. Para recuperarla tendrás que subir el archivo otra vez.',
      confirmLabel: 'Borrar',
      destructive: true,
    })
    if (!ok) return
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
    <>
      <Section title="Subir archivos" description="Manuales, preguntas frecuentes, políticas, catálogos. El asistente responde solo con lo que esté aquí.">
        <label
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
          className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-input px-6 py-10 text-center transition-colors hover:border-primary/40 hover:bg-accent/40 data-[over=true]:border-primary data-[over=true]:bg-accent/60 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <UploadIcon className="size-5" />
          </div>
          <span className="text-sm font-medium">Arrastra archivos aquí o haz clic para elegirlos</span>
          <span className="text-xs text-muted-foreground">PDF, Word, texto, Markdown, CSV o HTML, hasta 10 MB cada uno</span>
          <input
            type="file"
            accept={ACCEPT}
            multiple
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.length) uploadFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
        {uploads.length > 0 && (
          <ul className="flex flex-col divide-y rounded-lg border" aria-live="polite">
            {uploads.map((u) => (
              <li key={u.name} className="flex items-center gap-3 px-3 py-2 text-sm">
                {u.state === 'uploading' && <Loader2Icon className="size-4 shrink-0 animate-spin text-muted-foreground" />}
                {u.state === 'done' && <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600" />}
                {u.state === 'error' && <CircleAlertIcon className="size-4 shrink-0 text-destructive" />}
                <span className="min-w-0 flex-1 truncate font-medium">{u.name}</span>
                <span className={cn('shrink-0 text-xs', u.state === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
                  {u.state === 'uploading' ? 'Procesando…' : u.state === 'done' ? `Listo, ${u.message}` : u.message}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Lo que sabe el asistente"
        description="Cada documento se divide en fragmentos; el asistente busca los más relevantes para cada pregunta."
      >
        <ErrorNotice error={error} />
        {documents === null ? (
          <Loading />
        ) : documents.length === 0 ? (
          <EmptyState icon={FileTextIcon} title="Todavía no hay documentos">
            Sin documentos, el asistente responderá que no tiene esa información y ofrecerá pasar con una persona.
          </EmptyState>
        ) : (
          <ul className="-mx-5 divide-y border-y">
            {documents.map((doc) => (
              <li key={doc.id} className="group flex items-center gap-3 px-5 py-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <FileTextIcon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{doc.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {doc.chunkCount} {doc.chunkCount === 1 ? 'fragmento' : 'fragmentos'}
                    {doc.source && doc.source !== doc.title ? `, de ${doc.source}` : ''}, {formatDate(doc.createdAt)}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="sm" onClick={() => view(doc)}>
                    <EyeIcon /> <span className="max-sm:sr-only">Ver contenido</span>
                  </Button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" onClick={() => remove(doc)} aria-label={`Borrar ${doc.title}`}>
                        <Trash2Icon />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Borrar</TooltipContent>
                  </Tooltip>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Pegar texto" description="Para respuestas cortas que no están en ningún documento.">
        <form onSubmit={addText} className="flex flex-col gap-5">
          <Field label="Título">
            {(id) => <Input id={id} value={title} required onChange={(e) => setTitle(e.target.value)} placeholder="Ej: Horarios de atención" />}
          </Field>
          <Field label="Contenido">
            {(id) => <Textarea id={id} rows={6} className="min-h-32" value={text} required onChange={(e) => setText(e.target.value)} />}
          </Field>
          <div className="flex justify-end">
            <Button disabled={savingText || !title.trim() || !text.trim()}>
              {savingText && <Loader2Icon className="animate-spin" />}
              Agregar al conocimiento
            </Button>
          </div>
        </form>
      </Section>

      <Sheet open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
        <SheetContent className="w-full gap-0 sm:max-w-xl">
          <SheetHeader className="border-b pr-12">
            <SheetTitle className="truncate">{viewing?.document.title}</SheetTitle>
            <SheetDescription>
              Así quedó el texto que el asistente puede consultar. Si algo se leyó mal, corrígelo aquí mismo con el lápiz de cada fragmento.
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
            {viewing?.chunks.map((chunk) => (
              <ChunkCard
                key={`${viewing.document.id}-${chunk.index}`}
                chunk={chunk}
                onSave={async (content) => {
                  const saved = await api.updateChunk(tenant.id, viewing.document.id, chunk.index, content)
                  setViewing((v) => v && { ...v, chunks: v.chunks.map((c) => (c.index === saved.index ? saved : c)) })
                  toast.success(`Fragmento ${chunk.index + 1} actualizado`, { description: 'El asistente ya usa el texto corregido.' })
                }}
              />
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}

const MAX_CHUNK_CHARS = 4000

/** Un fragmento del visor. Con el lápiz se corrige ahí mismo; al guardar se recalcula su búsqueda. */
function ChunkCard({ chunk, onSave }: { chunk: { index: number; content: string }; onSave: (content: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(chunk.content)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const trimmed = text.trim()
  const unchanged = trimmed === chunk.content.trim()
  const tooLong = trimmed.length > MAX_CHUNK_CHARS

  function start() {
    setText(chunk.content)
    setError(null)
    setEditing(true)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!trimmed || unchanged || tooLong) return
    setSaving(true)
    setError(null)
    try {
      await onSave(trimmed)
      setEditing(false)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={cn('rounded-lg border bg-muted/30 p-3 transition-colors', editing && 'border-ring/60 bg-card')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">Fragmento {chunk.index + 1}</span>
        {!editing && (
          <Button variant="ghost" size="icon-xs" className="text-muted-foreground" onClick={start} aria-label={`Editar fragmento ${chunk.index + 1}`}>
            <PencilIcon />
          </Button>
        )}
      </div>
      {editing ? (
        <form onSubmit={save} className="mt-2 flex flex-col gap-2">
          <Textarea
            autoFocus
            value={text}
            rows={Math.min(16, Math.max(5, text.split('\n').length + 1))}
            aria-label={`Texto del fragmento ${chunk.index + 1}`}
            className="text-sm leading-relaxed"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditing(false)
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
          />
          <ErrorNotice error={error} />
          <div className="flex items-center justify-between gap-2">
            <span className={cn('text-xs tabular-nums', tooLong ? 'text-destructive' : 'text-muted-foreground')}>
              {trimmed.length.toLocaleString('es')} / {MAX_CHUNK_CHARS.toLocaleString('es')}
            </span>
            <div className="flex gap-1.5">
              <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setEditing(false)}>
                Cancelar
              </Button>
              <Button size="sm" disabled={saving || !trimmed || unchanged || tooLong}>
                {saving && <Loader2Icon className="animate-spin" />}
                {saving ? 'Guardando…' : 'Guardar'}
              </Button>
            </div>
          </div>
        </form>
      ) : (
        <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap">{chunk.content}</p>
      )}
    </div>
  )
}

import { useState } from 'react'
import { api, type Tenant, type TenantKeys } from '../api'
import type { ConfigDraft } from '../useConfigDraft'
import { CopyButton, ErrorNotice, ListEditor, Section, Snippet } from '../components/ui'
import { WhatsAppSection } from '../components/WhatsAppSection'

type Platform = 'html' | 'next' | 'server'

export function IntegrationTab({ tenant, draft, onChanged }: { tenant: Tenant; draft: ConfigDraft; onChanged: () => void }) {
  const [platform, setPlatform] = useState<Platform>('next')
  const [newKeys, setNewKeys] = useState<TenantKeys | null>(null)
  const [error, setError] = useState<unknown>(null)
  const origin = window.location.origin
  const publicKey = newKeys?.publicKey ?? tenant.publicKey

  async function rotate() {
    const ok = window.confirm(
      'Se generarán claves nuevas y las actuales dejarán de funcionar de inmediato. Tendrás que actualizarlas en el sitio de la empresa. ¿Continuar?',
    )
    if (!ok) return
    try {
      setNewKeys(await api.rotateKeys(tenant.id))
      onChanged()
    } catch (e) {
      setError(e)
    }
  }

  const snippets: Record<Platform, { title: string; code: string }[]> = {
    html: [
      {
        title: 'Antes de cerrar </body>',
        code: `<script src="${origin}/widget.js" data-key="${publicKey}" async></script>`,
      },
      {
        title: 'Si el usuario inició sesión (opcional)',
        code: `<script>
  // Permite que las acciones consulten los datos de este usuario.
  window.LoboluneConfig = { userToken: "TOKEN_DE_SESION_DEL_USUARIO" };
  window.Lobolune?.setUserToken(window.LoboluneConfig.userToken);
</script>`,
      },
    ],
    next: [
      {
        title: 'app/layout.tsx',
        code: `import Script from "next/script";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        {children}
        <Script
          src="${origin}/widget.js"
          data-key="${publicKey}"
          strategy="lazyOnload"
        />
      </body>
    </html>
  );
}`,
      },
      {
        title: 'Al iniciar sesión (opcional)',
        code: `"use client";
import { useEffect } from "react";

declare global {
  interface Window {
    Lobolune?: { setUserToken(token: string | null): void; open(): void; reset(): void };
    LoboluneConfig?: { userToken?: string | null };
  }
}

// Ponlo en el layout de las páginas con sesión, con el token que tus APIs aceptan.
export function LoboluneSession({ token }: { token: string | null }) {
  useEffect(() => {
    window.LoboluneConfig = { userToken: token }; // por si el widget aún no cargó
    window.Lobolune?.setUserToken(token);
  }, [token]);
  return null;
}`,
      },
    ],
    server: [
      {
        title: 'Variables de entorno del servidor',
        code: `LOBOLUNE_URL=${origin}
LOBOLUNE_SECRET_KEY=sk_...   # la clave secreta; nunca en el navegador`,
      },
      {
        title: 'app/api/soporte/route.ts (Next.js)',
        code: `export async function POST(req: Request) {
  const { conversationId, message } = await req.json();
  const headers = {
    "Content-Type": "application/json",
    "X-Api-Key": process.env.LOBOLUNE_SECRET_KEY!,
  };

  const id = conversationId ?? (await (await fetch(\`\${process.env.LOBOLUNE_URL}/v1/conversations\`, {
    method: "POST", headers, body: JSON.stringify({ channel: "api" }),
  })).json()).conversationId;

  const res = await fetch(\`\${process.env.LOBOLUNE_URL}/v1/conversations/\${id}/messages\`, {
    method: "POST", headers, body: JSON.stringify({ message }),
  });
  return Response.json({ conversationId: id, ...(await res.json()) }, { status: res.status });
}`,
      },
      {
        title: 'Atender lo escalado desde tu propio sistema (opcional)',
        code: `// Conversaciones que esperan a una persona
GET  ${origin}/v1/conversations?status=Escalated
// Responder como persona del equipo (llega al chat o al WhatsApp del cliente)
POST ${origin}/v1/conversations/{id}/reply   { "message": "...", "authorName": "Marta" }
// Devolver al asistente o cerrar
PUT  ${origin}/v1/conversations/{id}/status  { "status": "Open" | "Closed" }

// Todas con el header X-Api-Key: sk_...`,
      },
    ],
  }

  return (
    <div>
      <Section
        title="Chat en el sitio: dominios"
        description="Dominios desde los que se acepta la clave pública. Sin ninguno, el chat no funciona en el navegador."
      >
        <ListEditor
          items={draft.draft.allowedOrigins}
          onChange={(allowedOrigins) => draft.update((c) => ({ ...c, allowedOrigins }))}
          placeholder="https://app.empresa.com"
          addLabel="Agregar dominio"
        />
        <span className="hint">Incluye el protocolo y el puerto si no es el estándar, ej. http://localhost:3000 para desarrollo.</span>
      </Section>

      <WhatsAppSection tenant={tenant} onChanged={onChanged} />

      <Section title="Claves" description="La pública va en el sitio. La secreta es solo para servidores.">
        {newKeys && (
          <div className="notice moonlit">
            Claves nuevas generadas. Copia la secreta ahora: no se volverá a mostrar.
          </div>
        )}
        <div className="field">
          <span className="label">Clave pública</span>
          <div className="key-box">
            <code>{publicKey}</code>
            <CopyButton text={publicKey} />
          </div>
        </div>
        <div className="field">
          <span className="label">Clave secreta</span>
          {newKeys ? (
            <div className="key-box">
              <code>{newKeys.secretKey}</code>
              <CopyButton text={newKeys.secretKey} />
            </div>
          ) : (
            <span className="hint">Solo se muestra al crear la empresa o al generar claves nuevas.</span>
          )}
        </div>
        <ErrorNotice error={error} />
        <div>
          <button className="button danger" onClick={rotate}>
            Generar claves nuevas
          </button>
        </div>
      </Section>

      <Section title="Instalar" description="Copia el código según dónde vas a integrar el chat.">
        <div className="segmented" role="group" aria-label="Plataforma">
          {(
            [
              ['next', 'Next.js'],
              ['html', 'Cualquier sitio'],
              ['server', 'Desde tu servidor'],
            ] as [Platform, string][]
          ).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={platform === value} onClick={() => setPlatform(value)}>
              {label}
            </button>
          ))}
        </div>
        {snippets[platform].map((s) => (
          <Snippet key={s.title} title={s.title} code={s.code} />
        ))}
        {platform !== 'server' && draft.draft.allowedOrigins.length === 0 && (
          <div className="notice moonlit">Agrega al menos un dominio arriba para que el chat funcione en el sitio.</div>
        )}
      </Section>
    </div>
  )
}

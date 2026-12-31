import { ExternalLink } from "lucide-react";

type IntegratedToolFrameProps = {
  title: string;
  description: string;
  src: string;
};

export function IntegratedToolFrame({ title, description, src }: IntegratedToolFrameProps) {
  return (
    <section className="mx-auto max-w-7xl space-y-4 p-3 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <a className="inline-flex min-h-10 items-center gap-2 rounded-md border px-3 text-sm hover:bg-muted" href={src} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          <ExternalLink className="h-4 w-4" /> 별도 화면으로 열기
        </a>
      </header>
      <div className="h-[calc(100dvh-13rem)] min-h-[34rem] overflow-hidden rounded-lg border bg-card shadow-sm">
        <iframe title={title} src={src} className="h-full w-full border-0 bg-white" loading="eager" referrerPolicy="no-referrer" />
      </div>
    </section>
  );
}

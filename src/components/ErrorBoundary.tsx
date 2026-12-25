import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Ocorreu um erro inesperado na central de operações.',
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="w-full h-full flex items-center justify-center bg-[#0b1b33] text-[#e8eef7] p-6">
        <div className="max-w-md w-full bg-[#081326] border border-white/15 rounded-xl p-6 space-y-4">
          <h1 className="text-lg font-bold text-white">Falha inesperada na aplicação</h1>
          <p className="text-xs text-slate-300 leading-relaxed break-words">
            Não foi possível concluir a operação solicitada. Recarregue a página para continuar.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
          >
            Recarregar Central 190
          </button>
        </div>
      </div>
    );
  }
}

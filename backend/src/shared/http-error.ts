/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Arquivo de infraestrutura/entrada da aplicação.
- Não define diretamente regras de escala; pode registrar rotas, inicializar serviços ou tratar requisições.
*/

export class HttpError extends Error {
  constructor(public statusCode: number, message: string) { super(message); this.name = "HttpError"; }
}

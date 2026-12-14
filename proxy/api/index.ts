import { handle } from '../src/handler.js'

const env = () => process.env as unknown as Parameters<typeof handle>[1]

export function GET(request: Request) {
  return handle(request, env())
}

export function POST(request: Request) {
  return handle(request, env())
}

export function OPTIONS(request: Request) {
  return handle(request, env())
}

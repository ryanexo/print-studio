import { resolve } from 'node:path'

import { openDatabase } from './storage/sqlite.ts'

const [tenant, login, suppliedPassword] = process.argv.slice(2)
const password = process.env.PRINTER_USER_PASSWORD ?? suppliedPassword
if (!tenant || !login || !password) {
  throw new Error(
    'Set PRINTER_USER_PASSWORD and run: pnpm server:user -- <tenant> <login>',
  )
}
const database = openDatabase(
  process.env.PRINTER_DATABASE ??
    resolve(import.meta.dirname, '../../../.saas-data/printer.sqlite'),
)
try {
  database.createUser(tenant, login, password)
  console.log(`Created user ${login} in tenant ${tenant}`)
} finally {
  database.close()
}

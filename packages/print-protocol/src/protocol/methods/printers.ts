import { array, empty } from '../decode.js'
import { decodePrinter } from '../print.js'
import { defineProcedure } from '../procedure.js'

export const listPrinters = defineProcedure(
  'printers.list',
  'authenticated',
  empty,
  (value) => array(value, decodePrinter),
)

export const selectPrinter = defineProcedure(
  'printers.select',
  'authenticated',
  empty,
  decodePrinter,
)

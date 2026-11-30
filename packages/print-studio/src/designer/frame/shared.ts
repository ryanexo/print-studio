import * as vue from 'vue'

import * as popupContainer from '../../components/popup-layer/container'
import * as formContext from '../../components/s-form/context'
import * as fieldStatus from '../../components/s-form/field-status'
import * as zIndex from '../../composables/use-z-index'
import * as errors from '../../core/errors'
import * as locales from '../../locales/runtime'
import * as workerClient from '../../parser/worker/worker-client'
import * as domainCommands from '../commands/domain-commands'
import * as editorRuntime from '../context/editor-runtime'
import * as editorView from '../context/editor-view'
import * as inspectorLayout from '../context/inspector-layout'
import * as bindings from '../facade/bindings'
import * as editorResources from '../services/editor-resources'
import * as stageService from '../services/stage-service'

export const frameShared = {
  bindings,
  domainCommands,
  editorResources,
  editorRuntime,
  editorView,
  errors,
  fieldStatus,
  formContext,
  inspectorLayout,
  locales,
  popupContainer,
  stageService,
  vue,
  workerClient,
  zIndex,
}

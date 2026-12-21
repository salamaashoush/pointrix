// The constructors the framework adapters wrap.

import { Pointrix } from './nano'
import type { PointrixOptions } from './nano'
import { Draggable } from './drag'
import type { DragOptions } from './drag'
import { Resizable } from './resize'
import type { ResizeOptions } from './resize'
import { Gesturable } from './gesture'
import type { GestureOptions } from './gesture'
import { Dropzone } from './dropzone'
import type { DropzoneOptions } from './dropzone'
import { Sortable } from './sortable'
import type { SortableOptions } from './sortable'
import { bind, bindInteractable } from './binding'
import type { Binding, InteractableInstance, InteractableOptions } from './binding'

// Separate exports, so an app that only drags does not ship the rest.

export function pointrix(el: HTMLElement, options: PointrixOptions): Binding<Pointrix, PointrixOptions> {
  return bind((e, o: PointrixOptions) => new Pointrix(e, o), el, options)
}

export function draggable(el: HTMLElement, options: DragOptions): Binding<Draggable, DragOptions> {
  return bind((e, o: DragOptions) => new Draggable(e, o), el, options)
}

export function resizable(el: HTMLElement, options: ResizeOptions): Binding<Resizable, ResizeOptions> {
  return bind((e, o: ResizeOptions) => new Resizable(e, o), el, options)
}

export function gesturable(el: HTMLElement, options: GestureOptions): Binding<Gesturable, GestureOptions> {
  return bind((e, o: GestureOptions) => new Gesturable(e, o), el, options)
}

export function dropzone(el: HTMLElement, options: DropzoneOptions): Binding<Dropzone, DropzoneOptions> {
  return bind((e, o: DropzoneOptions) => new Dropzone(e, o), el, options)
}

export function sortable(el: HTMLElement, options: SortableOptions): Binding<Sortable, SortableOptions> {
  return bind((e, o: SortableOptions) => new Sortable(e, o), el, options)
}

export function interactable(
  el: HTMLElement,
  options: InteractableOptions,
): Binding<InteractableInstance, InteractableOptions> {
  return bindInteractable(
    {
      drag: (e, o) => new Draggable(e, o),
      resize: (e, o) => new Resizable(e, o),
      gesture: (e, o) => new Gesturable(e, o),
    },
    el,
    options,
  )
}

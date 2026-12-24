// lets plain tsc (and editors without the Svelte plugin) resolve .svelte imports
declare module '*.svelte' {
  import type { Component } from 'svelte'
  const component: Component<any>
  export default component
}

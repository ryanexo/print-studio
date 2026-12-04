import type { MenuValue } from 'tdesign-vue-next'
import type { PropType, VNode } from 'vue'
import type { RouteRecordRaw } from 'vue-router'

import { Icon, Menu, MenuItem, Submenu } from 'tdesign-vue-next'
import { computed, defineComponent, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { MenuProps } from '@/pages/core/layout/types/menu'

import { CoreRouteNameEnum } from '@/router/constants/route-enum'
import { useLayoutStore } from '@/stores'
import { useClassNs } from '@/utils/bem'

import '../styles/app-menu.css'

const AppMenuItem = defineComponent<MenuProps>({
  name: 'AppMenuItem',
  props: {
    menus: {
      required: true,
      type: Array as PropType<RouteRecordRaw[]>,
    },
  },
  setup(props: MenuProps) {
    const ns = useClassNs('app-menu')
    const router = useRouter()

    return () => {
      const result: VNode[] = []

      props.menus.forEach((menu) => {
        const { children, meta, name, path } = menu
        if (!meta || meta.hiddenInMenu) {
          return
        }

        const isLeaf = !Array.isArray(children) || children.length === 0
        const uniqueName = name ? String(name) : path

        const icon = () => {
          const menuIcon = meta.icon ? <Icon name={meta.icon} /> : <></>
          return <span class={ns.e('icon')}>{menuIcon}</span>
        }

        if (isLeaf) {
          result.push(
            <MenuItem
              content={meta.title}
              href={meta.externalUrl}
              key={uniqueName}
              router={meta.externalUrl ? undefined : router}
              routerLink={!meta.externalUrl}
              target={meta.externalUrl ? '_blank' : undefined}
              to={{ path: menu.path, query: meta.query }}
              value={uniqueName}
            >
              {{ icon }}
            </MenuItem>,
          )
        } else {
          result.push(
            <Submenu key={uniqueName} title={meta.title} value={uniqueName}>
              {{
                default: () => <AppMenuItem menus={children} />,
                icon,
              }}
            </Submenu>,
          )
        }
      })

      return result
    }
  },
})

const AppMenu = defineComponent({
  name: 'AppMenu',
  setup() {
    const route = useRoute()
    const router = useRouter()
    const layoutStore = useLayoutStore()
    const menuRoutes =
      router.options.routes.find(({ name }) => name === CoreRouteNameEnum.Home)
        ?.children ?? []
    const activeMenu = computed(() => String(route.name ?? route.path))
    const expanded = ref<MenuValue[]>([])
    const ns = useClassNs('app-menu')

    const onUpdateExpanded = (value: MenuValue[]) => {
      expanded.value = value
    }

    watch(
      () => route.matched,
      (matched) => {
        expanded.value = matched
          .slice(0, -1)
          .filter(({ meta }) => !meta.hiddenInMenu)
          .map(({ name, path }) => String(name ?? path))
      },
      { immediate: true },
    )

    return () => {
      return (
        <Menu
          class={[ns.b(), 'w-full!']}
          collapsed={layoutStore.sidebarCollapsed}
          expanded={expanded.value}
          expandMutex={true}
          onExpand={onUpdateExpanded}
          value={activeMenu.value}
          width="100%"
        >
          <AppMenuItem menus={menuRoutes} />
        </Menu>
      )
    }
  },
})

export { AppMenu as default }

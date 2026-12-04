import type { RouteRecordNormalized } from 'vue-router'

import { Icon, MenuFoldIcon, MenuUnfoldIcon } from 'tdesign-icons-vue-next'
import { Breadcrumb, BreadcrumbItem, Button } from 'tdesign-vue-next'
import { computed, defineComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { CoreRouteNameEnum } from '@/router/constants/route-enum'
import { useLayoutStore } from '@/stores'

const MenuBreadcrumb = defineComponent({
  name: 'MenuBreadcrumb',
  setup() {
    const route = useRoute()
    const router = useRouter()
    const breadcrumbs = computed(() =>
      route.matched.filter(
        ({ meta, name }) => name !== CoreRouteNameEnum.Home && meta.title,
      ),
    )

    const onClick = (data: RouteRecordNormalized) => {
      if (data.name) {
        void router.push({ name: data.name })
      }
    }

    return () => {
      const items = breadcrumbs.value

      return (
        <Breadcrumb>
          {items.map((item) => (
            <BreadcrumbItem
              key={String(item.name ?? item.path)}
              onClick={() => onClick(item)}
            >
              {{
                default: () => item.meta?.title,
                icon: () =>
                  item.meta?.icon ? <Icon name={item.meta.icon} /> : null,
              }}
            </BreadcrumbItem>
          ))}
        </Breadcrumb>
      )
    }
  },
})

const AppStatusBar = defineComponent({
  name: 'AppStatusBar',
  setup() {
    const layoutStore = useLayoutStore()

    return () => {
      return (
        <div class="border-b-divider flex h-(--app-status-bar-height) items-center gap-x-2 border-b bg-white px-3">
          <Button
            aria-label={layoutStore.sidebarCollapsed ? '展开侧栏' : '收起侧栏'}
            onClick={() => layoutStore.toggleSidebar()}
            shape="square"
            variant="text"
          >
            {layoutStore.sidebarCollapsed ? (
              <MenuUnfoldIcon />
            ) : (
              <MenuFoldIcon />
            )}
          </Button>
          <MenuBreadcrumb />
          <span class="text-t-secondary ml-auto hidden text-xs sm:inline">
            PrintStack 生产打印示例
          </span>
        </div>
      )
    }
  },
})

export { AppStatusBar as default }

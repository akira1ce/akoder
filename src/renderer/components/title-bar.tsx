export function TitleBar() {
  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 z-20 h-(--titlebar-height) w-full select-none [-webkit-app-region:drag] sm:w-[184px] lg:w-[220px]"
    />
  )
}

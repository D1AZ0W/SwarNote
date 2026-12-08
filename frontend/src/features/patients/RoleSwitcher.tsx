import { Stethoscope, UserRound } from 'lucide-react'

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useRole } from '@/lib/role'

export function RoleSwitcher() {
  const { role, setRole } = useRole()

  function handleValueChange(value: string) {
    if (value === 'doctor' || value === 'nurse') {
      setRole(value)
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-xs font-medium text-muted-foreground sm:inline">Role</span>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        spacing={0}
        value={role}
        onValueChange={handleValueChange}
        aria-label="Clinician role"
      >
        <ToggleGroupItem
          value="doctor"
          aria-label="Doctor role"
          className="min-h-9 px-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
        >
          <Stethoscope data-icon="inline-start" aria-hidden="true" />
          Doctor
        </ToggleGroupItem>
        <ToggleGroupItem
          value="nurse"
          aria-label="Nurse role"
          className="min-h-9 px-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
        >
          <UserRound data-icon="inline-start" aria-hidden="true" />
          Nurse
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  )
}

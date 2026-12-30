import * as React from 'react';
import { Input } from './ui/input';
import { Label } from './ui/label';

export function ReportOrganisation({ value, onChange }: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = React.useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Organisation name (optional)</Label>
      <Input id={id} maxLength={80} value={value} onChange={e => onChange(e.target.value)} />
    </div>
  );
}

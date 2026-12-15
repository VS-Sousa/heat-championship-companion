import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { I18nService } from '../i18n/i18n.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = async (
  component
) => {
  if (!component?.hasUnsavedChanges?.()) return true;

  const confirmDialog = inject(ConfirmDialogService);
  const i18n = inject(I18nService);

  return confirmDialog.confirm({
    title: i18n.t('common.confirmDiscardTitle'),
    message: i18n.t('common.confirmDiscardMessage'),
    confirmLabel: i18n.t('common.discardChanges'),
    cancelLabel: i18n.t('common.keepEditing'),
    danger: true,
  });
};

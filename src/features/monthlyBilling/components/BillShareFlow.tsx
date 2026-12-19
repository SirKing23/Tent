import { Modal, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { InvoiceSettings } from "../../invoiceSettings/types";
import type { BillShareTarget } from "../logic/billShare";
import { BillInvoiceModal } from "./BillInvoiceModal";
import { BillShareSheet } from "./BillShareSheet";

/** One modal so the picker and invoice preview share a single native modal. */
export function BillShareFlow({
  target,
  selectedIds,
  photoIds,
  subMeterPhotoIds,
  confirmedIds,
  confirmedPhotoIds,
  confirmedSubMeterPhotoIds,
  invoiceSettings,
  onChange,
  onChangePhotos,
  onChangeSubMeterPhotos,
  onClose,
  onBack,
  onShare,
}: {
  target: BillShareTarget;
  selectedIds: readonly string[];
  photoIds: readonly string[];
  subMeterPhotoIds: readonly string[];
  confirmedIds: string[] | null;
  confirmedPhotoIds: string[] | null;
  confirmedSubMeterPhotoIds: string[] | null;
  invoiceSettings: InvoiceSettings;
  onChange: (selectedBillIds: string[]) => void;
  onChangePhotos: (photoBillIds: string[]) => void;
  onChangeSubMeterPhotos: (photoBillIds: string[]) => void;
  onClose: () => void;
  onBack: () => void;
  onShare: (
    selectedBillIds: string[],
    photoBillIds: string[],
    subMeterPhotoBillIds: string[],
  ) => void;
}) {
  const preview =
    confirmedIds !== null &&
    confirmedPhotoIds !== null &&
    confirmedSubMeterPhotoIds !== null;

  return (
    <Modal
      animationType="slide"
      onRequestClose={preview ? onBack : onClose}
      statusBarTranslucent
      transparent
      visible
    >
      {preview ? (
        <BillInvoiceModal
          invoiceSettings={invoiceSettings}
          onBack={onBack}
          onClose={onClose}
          photoBillIds={confirmedPhotoIds}
          selectedBillIds={confirmedIds}
          subMeterPhotoBillIds={confirmedSubMeterPhotoIds}
          target={target}
        />
      ) : (
        <View className="flex-1 justify-end bg-black/40">
          <Pressable
            accessibilityLabel="Close utility selection"
            className="absolute inset-0"
            onPress={onClose}
          />
          <SafeAreaView
            edges={["bottom"]}
            style={{ backgroundColor: "#fff", maxHeight: "88%" }}
          >
            <BillShareSheet
              onChange={onChange}
              onChangePhotos={onChangePhotos}
              onChangeSubMeterPhotos={onChangeSubMeterPhotos}
              onClose={onClose}
              onShare={onShare}
              photoIds={photoIds}
              selectedIds={selectedIds}
              subMeterPhotoIds={subMeterPhotoIds}
              target={target}
            />
          </SafeAreaView>
        </View>
      )}
    </Modal>
  );
}

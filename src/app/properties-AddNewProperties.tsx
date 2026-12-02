import { MaterialCommunityIcons } from "@expo/vector-icons";
import Ionicons from "@react-native-vector-icons/ionicons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FORM_SCROLL_OFFSET } from "../constants/ui";
import { getRevealOffset } from "../hooks/useKeyboardAwareScroll";
import {
  getUtilityIcon,
  getUtilityIconStyle,
} from "../features/bills/components/utilityIcons";
import {
  getDueDateSummary,
  isFixedShareCandidate,
  isSubMeterCandidate,
} from "../features/bills/logic/billingRules";
import type { BillingItem } from "../features/bills/types";
import { AddressPickerSheet } from "../features/properties/components/AddressPickerSheet";
import { PropertyContractsStep } from "../features/tenancy/components/PropertyContractsStep";
import {
  BillDetailModal,
  TenantDetailModal,
} from "../features/properties/components/PropertyDetailModals";
import {
  EmptyState,
  FieldInput,
  SectionHeader,
  SelectField,
} from "../features/properties/components/PropertyFormFields";
import { usePropertyForm } from "../features/properties/hooks/usePropertyForm";
import { usePhAddresses } from "../features/properties/hooks/usePhAddresses";
import {
  COUNTRIES,
  HOME_COUNTRY,
  isHomeCountry,
} from "../features/properties/logic/countries";
import {
  barangaysForCity,
  citiesForProvince,
  findCityCode,
  findProvinceCode,
} from "../features/properties/logic/phAddresses";
import { validatePropertyInfoStep } from "../features/properties/logic/propertyRules";
import type { PropertyType } from "../features/properties/types";
import { getTenantName } from "../features/tenants/logic/tenantRules";
import type { Tenant } from "../features/tenants/types";
import { useImageSourcePicker } from "../hooks/useImageSourcePicker";
import { resolvePhotoUri } from "../services/photoStorage";
import { formatCurrency, getActiveCurrency } from "../utils/currency";
import { parseAmount } from "../utils/number";

// ─── step indices ────────────────────────────────────────────────────────────

const STEPS = [
  "Property Info",
  "Bills",
  "Tenants",
  "Contracts",
  "Photos",
  "Summary",
] as const;
type Step = 0 | 1 | 2 | 3 | 4 | 5;

// ─── Main screen ─────────────────────────────────────────────────────────────

export default function PropertiesAddNewScreen() {
  const router = useRouter();
  const {
    id,
    parentBuildingId: presetParentBuildingId,
    type: presetType,
  } = useLocalSearchParams<{
    id?: string;
    parentBuildingId?: string;
    type?: string;
  }>();

  // Units created from a building's Units page arrive pre-set to "Unit"
  // with their parent building locked.
  const isNewUnit =
    !id && presetType === "Unit" && Boolean(presetParentBuildingId);

  const [step, setStep] = useState<Step>(0);
  const {
    form,
    bills,
    tenants,
    buildings,
    isSaving,
    update,
    applyParentAddress,
    clearAddress,
    toggleBill,
    toggleSubMeterBill,
    toggleFixedShare,
    setFixedShareAmount,
    toggleTenant,
    contractFor,
    updateContract,
    noContractNeeded,
    setNoContractNeeded,
    getContractChanges,
    validateContracts,
    addPhotos,
    removePhoto,
    save: saveProperty,
    countChildUnits,
    deleteRecord,
  } = usePropertyForm({ id, presetParentBuildingId, presetType });
  const { pickImages } = useImageSourcePicker();

  // Modals
  const [previewBill, setPreviewBill] = useState<BillingItem | null>(null);
  const [previewTenant, setPreviewTenant] = useState<Tenant | null>(null);
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [buildingMenuOpen, setBuildingMenuOpen] = useState(false);

  const selectedTenants = useMemo(
    () => tenants.filter((tenant) => form.tenantIds.includes(tenant.id)),
    [form.tenantIds, tenants],
  );

  // "Use parent building address" toggle
  const [useParentAddress, setUseParentAddress] = useState(false);
  const parentBuilding = buildings.find(
    (building) => building.id === form.parentBuildingId,
  );
  const isUsingParentAddress =
    useParentAddress ||
    (Boolean(id) &&
      form.type === "Unit" &&
      parentBuilding !== undefined &&
      form.street === parentBuilding.street &&
      form.street2 === parentBuilding.street2 &&
      form.barangay === parentBuilding.barangay &&
      form.city === parentBuilding.city &&
      form.province === parentBuilding.province &&
      form.zipCode === parentBuilding.zipCode &&
      form.country === parentBuilding.country);

  // Address autocomplete: bundled PSGC lists, resolved from the typed names so
  // properties saved before the pickers existed keep working.
  const { dataset: addressDataset, error: addressError } = usePhAddresses();
  const [addressPicker, setAddressPicker] = useState<
    "country" | "province" | "city" | "barangay" | null
  >(null);

  const usesCascadingAddress = isHomeCountry(form.country) && !addressError;
  const provinceCode = useMemo(
    () =>
      addressDataset
        ? findProvinceCode(addressDataset, form.province)
        : undefined,
    [addressDataset, form.province],
  );
  const cityCode = useMemo(
    () =>
      addressDataset
        ? findCityCode(addressDataset, provinceCode, form.city)
        : undefined,
    [addressDataset, provinceCode, form.city],
  );

  const countryItems = useMemo(
    () => COUNTRIES.map((country) => ({ key: country.code, label: country.name })),
    [],
  );
  const provinceItems = useMemo(
    () =>
      (addressDataset?.provinces ?? []).map((province) => ({
        key: province.code,
        label: province.name,
      })),
    [addressDataset],
  );
  const cityItems = useMemo(
    () =>
      (addressDataset ? citiesForProvince(addressDataset, provinceCode) : []).map(
        (city) => ({ key: city.code, label: city.name }),
      ),
    [addressDataset, provinceCode],
  );
  const barangayItems = useMemo(
    () =>
      (addressDataset ? barangaysForCity(addressDataset, cityCode) : []).map(
        (name, index) => ({ key: `${cityCode}-${index}`, label: name }),
      ),
    [addressDataset, cityCode],
  );

  const selectCountry = useCallback(
    (name: string) => {
      update("country", name);
      if (!isHomeCountry(name)) {
        update("province", "");
        update("city", "");
        update("barangay", "");
      }
    },
    [update],
  );

  const selectProvince = useCallback(
    (name: string) => {
      if (name === form.province) return;
      update("province", name);
      update("city", "");
      update("barangay", "");
    },
    [form.province, update],
  );

  const selectCity = useCallback(
    (name: string) => {
      if (name !== form.city) update("barangay", "");
      update("city", name);
    },
    [form.city, update],
  );

  const scrollRef = useRef<ScrollViewInstance>(null);

  // Auto-scroll support: remember each input's position and scroll the
  // focused one into view once the keyboard has shrunk the viewport.
  const fieldY = useRef<Record<string, number>>({});
  const focusedField = useRef<string | null>(null);

  const scrollToField = useCallback((key: string | null) => {
    if (!key) return;
    const y = fieldY.current[key];
    if (y === undefined) return;
    scrollRef.current?.scrollTo({
      y: Math.max(0, y - FORM_SCROLL_OFFSET),
      animated: true,
    });
  }, []);

  // Steps without registered field positions (Bills, Tenants, Contracts…) are
  // measured instead, so their inputs also clear the keyboard.
  const viewportRef = useRef<ViewInstance>(null);
  const scrollOffset = useRef(0);

  /** Scrolls whichever input is focused above the keyboard. */
  const measureAndReveal = useCallback(() => {
    const input = TextInput.State.currentlyFocusedInput();
    if (!input) return;

    input.measureInWindow((_x, fieldYValue, _width, fieldHeight) => {
      viewportRef.current?.measureInWindow(
        (_viewX, viewportY, _viewWidth, viewportHeight) => {
          const offset = getRevealOffset({
            fieldY: fieldYValue,
            fieldHeight,
            viewportY,
            viewportHeight,
          });
          if (offset === 0) return;
          scrollRef.current?.scrollTo({
            y: Math.max(0, scrollOffset.current + offset),
            animated: true,
          });
        },
      );
    });
  }, []);

  // With the keyboard already open the layout is final, so move right away.
  const revealFocusedInput = useCallback(() => {
    if (Keyboard.isVisible()) measureAndReveal();
  }, [measureAndReveal]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let frame: number | null = null;

    const sub = Keyboard.addListener("keyboardDidShow", () => {
      if (focusedField.current) {
        scrollToField(focusedField.current);
        return;
      }
      // Let the keyboard padding land before measuring the visible area.
      timer = setTimeout(() => {
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(measureAndReveal);
        });
      }, 50);
    });

    return () => {
      sub.remove();
      if (timer) clearTimeout(timer);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [measureAndReveal, scrollToField]);

  // A field remembered on a previous step must not steer the current one.
  useEffect(() => {
    focusedField.current = null;
  }, [step]);

  // ── photos ─────────────────────────────────────────────────────────────────

  const pickPhotos = async (source: "gallery" | "camera") => {
    const uris = await pickImages(source, {
      allowsMultipleSelection: source === "gallery",
      cameraPermissionMessage: "Camera access is needed to take a photo.",
      libraryPermissionMessage: "Photo library access is needed to choose photos.",
    });
    addPhotos(uris);
  };

  const choosePhotoSource = () =>
    Alert.alert("Add photo", "Choose a photo source", [
      { text: "Cancel", style: "cancel" },
      { text: "Take photo", onPress: () => void pickPhotos("camera") },
      { text: "Choose from library", onPress: () => void pickPhotos("gallery") },
    ]);

  // ── validation ─────────────────────────────────────────────────────────────

  const validateStep0 = () => {
    const validation = validatePropertyInfoStep(form);
    if (!validation.valid) {
      Alert.alert(validation.title, validation.message);
      return false;
    }
    return true;
  };

  const validateStep3 = () => {
    const validation = validateContracts();
    if (!validation.valid) {
      Alert.alert(validation.title, validation.message);
      return false;
    }
    return true;
  };

  const goNext = () => {
    if (step === 0 && !validateStep0()) return;
    if (step === 3 && !validateStep3()) return;
    setStep((s) => Math.min(s + 1, 5) as Step);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const goBack = () => {
    setStep((s) => Math.max(s - 1, 0) as Step);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const goToStep = (targetStep: Step) => {
    if (!id || targetStep === step) return;
    if (targetStep > step && step === 0 && !validateStep0()) return;
    if (targetStep > step && step === 3 && !validateStep3()) return;
    setStep(targetStep);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  // ── save ───────────────────────────────────────────────────────────────────

  const persist = async () => {
    try {
      await saveProperty();
      router.back();
    } catch (error) {
      console.error("Unable to save property:", error);
      Alert.alert(
        "Save failed",
        "The property could not be saved. Please try again.",
      );
    }
  };

  const save = () => {
    if (!validateStep3()) return;

    const changes = getContractChanges();
    if (changes.length === 0) {
      void persist();
      return;
    }

    const contracts = changes.map((change) => change.contractNumber).join(", ");
    Alert.alert(
      "Replace existing contract?",
      `${contracts} will be terminated automatically and this edited contract will become the new contract. The previous contract stays in the property history.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Save changes", onPress: () => void persist() },
      ],
    );
  };

  const remove = () => {
    if (!id) return;

    // A building can only be removed once its units are gone or reassigned.
    void (async () => {
      const childUnitCount = await countChildUnits();
      if (childUnitCount > 0) {
        Alert.alert(
          "Building has units",
          `This building still has ${childUnitCount} unit${
            childUnitCount === 1 ? "" : "s"
          }. Reassign or delete those units first.`,
        );
        return;
      }

      Alert.alert(
        "Delete property?",
        "This will remove the property from the directory.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: () =>
              void (async () => {
                await deleteRecord();
                router.back();
              })(),
          },
        ],
      );
    })();
  };

  // ── render ─────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView edges={["bottom"]} style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: id
            ? "Edit Property"
            : isNewUnit
              ? "New Unit"
              : "New Property",
        }}
      />

      {/* ── Step header: tabs when editing, numbered progress when creating ── */}
      {id ? (
        <View style={styles.stepTabsWrap}>
          <ScrollView
            contentContainerStyle={styles.stepTabs}
            horizontal
            showsHorizontalScrollIndicator={false}
          >
            {STEPS.map((label, i) => (
              <Pressable
                key={label}
                accessibilityLabel={`Go to ${label}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: i === step }}
                onPress={() => goToStep(i as Step)}
                style={[styles.stepTab, i === step && styles.stepTabActive]}
              >
                <Text
                  style={[
                    styles.stepTabText,
                    i === step && styles.stepTabTextActive,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : (
        <View style={styles.progress}>
          {STEPS.map((label, i) => (
            <View key={label} style={styles.progressItem}>
              <View
                style={[
                  styles.progressDot,
                  i === step && styles.progressDotActive,
                  i < step && styles.progressDotDone,
                ]}
              >
                {i < step ? (
                  <Ionicons color="#fff" name="checkmark" size={12} />
                ) : (
                  <Text
                    style={[
                      styles.progressDotText,
                      i === step && styles.progressDotTextActive,
                    ]}
                  >
                    {i + 1}
                  </Text>
                )}
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.progressLabel,
                  i === step && styles.progressLabelActive,
                ]}
              >
                {label}
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* ── Scrollable content & Nav wrapped in KeyboardAvoidingView ───────── */}
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <View ref={viewportRef} style={styles.flex}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          onScroll={(event) => {
            scrollOffset.current = event.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          style={styles.flex}
        >
        {/* ── STEP 0 ── Property Information ─────────────────────────── */}
        {step === 0 && (
          <View>
            <SectionHeader
              eyebrow="Step 1 of 6"
              title={
                id
                  ? "Edit Property Info"
                  : isNewUnit
                    ? "Unit Information"
                    : "Property Information"
              }
            />

            <FieldInput
              label="Property Name"
              onChangeText={(v) => update("name", v)}
              onFocus={() => {
                focusedField.current = "name";
                scrollToField("name");
              }}
              onLayout={(e: LayoutChangeEvent) => {
                fieldY.current.name = e.nativeEvent.layout.y;
              }}
              placeholder="e.g. Oakwood Building A"
              value={form.name}
            />

            {/* Type dropdown — locked when adding a unit to a building */}
            <View style={styles.field}>
              <Text style={styles.label}>Type</Text>
              <Pressable
                accessibilityState={{ disabled: isNewUnit }}
                disabled={isNewUnit}
                onPress={() => setTypeMenuOpen((o) => !o)}
                style={[styles.select, isNewUnit && styles.inputLocked]}
              >
                <Text
                  style={[
                    form.type ? styles.selectText : styles.placeholder,
                    isNewUnit && styles.lockedText,
                  ]}
                >
                  {form.type || "Select type"}
                </Text>
                <Ionicons
                  color={isNewUnit ? "#96a4b7" : "#526986"}
                  name={isNewUnit ? "lock-closed" : typeMenuOpen ? "chevron-up" : "chevron-down"}
                  size={16}
                />
              </Pressable>
              {typeMenuOpen && !isNewUnit && (
                <View style={styles.dropdown}>
                  {(["Building", "Unit"] as PropertyType[]).map((t) => (
                    <Pressable
                      key={t}
                      onPress={() => {
                        update("type", t);
                        if (t === "Building") update("parentBuildingId", null);
                        if (t === "Building") {
                          setUseParentAddress(false);
                          clearAddress();
                        }
                        setTypeMenuOpen(false);
                      }}
                      style={styles.option}
                    >
                      <Text style={styles.optionText}>{t}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            {/* Building selector — only when type is Unit */}
            {form.type === "Unit" && (
              <View style={styles.field}>
                <Text style={styles.label}>Parent Building</Text>
                <Pressable
                  accessibilityState={{ disabled: isNewUnit }}
                  disabled={isNewUnit}
                  onPress={() => setBuildingMenuOpen((o) => !o)}
                  style={[styles.select, isNewUnit && styles.inputLocked]}
                >
                  <Text
                    numberOfLines={1}
                    style={
                      form.parentBuildingId
                        ? [styles.selectText, isNewUnit && styles.lockedText]
                        : styles.placeholder
                    }
                  >
                    {form.type === "Unit"
                      ? (buildings.find((b) => b.id === form.parentBuildingId)
                          ?.name ??
                        (isNewUnit
                          ? "Parent building unavailable"
                          : "Select a building"))
                      : "Select a building"}
                  </Text>
                  <Ionicons
                    color={isNewUnit ? "#96a4b7" : "#526986"}
                    name={
                      isNewUnit
                        ? "lock-closed"
                        : buildingMenuOpen
                          ? "chevron-up"
                          : "chevron-down"
                    }
                    size={16}
                  />
                </Pressable>
                {buildingMenuOpen && !isNewUnit && (
                  <View style={styles.dropdown}>
                    {buildings.length === 0 ? (
                      <View style={styles.option}>
                        <Text style={[styles.optionText, { color: "#8b9bb0" }]}>
                          No buildings saved yet
                        </Text>
                      </View>
                    ) : (
                      buildings.map((b) => (
                        <Pressable
                          key={b.id}
                          onPress={() => {
                            update("parentBuildingId", b.id);
                            if (isUsingParentAddress) applyParentAddress(b.id);
                            setBuildingMenuOpen(false);
                          }}
                          style={styles.option}
                        >
                          <Text style={styles.optionText}>{b.name}</Text>
                        </Pressable>
                      ))
                    )}
                  </View>
                )}
              </View>
            )}

            <Text style={styles.sectionSub}>Address</Text>

            {/* "Use parent building address" checkbox — only shown when a building is selected */}
            {form.type === "Unit" && form.parentBuildingId ? (
              <Pressable
                onPress={() => {
                  const next = !isUsingParentAddress;
                  setUseParentAddress(next);
                  if (next) {
                    applyParentAddress(form.parentBuildingId!);
                  } else {
                    clearAddress();
                  }
                }}
                style={styles.useParentRow}
              >
                <View
                  style={[
                    styles.checkbox,
                    isUsingParentAddress && styles.checkboxChecked,
                    styles.useParentCheckbox,
                  ]}
                >
                  {isUsingParentAddress && (
                    <Ionicons color="#fff" name="checkmark" size={14} />
                  )}
                </View>
                <View style={styles.useParentText}>
                  <Text style={styles.useParentLabel}>
                    Use parent building address
                  </Text>
                  <Text style={styles.useParentSub}>
                    {isUsingParentAddress
                      ? "Address copied from building — fields are locked"
                      : "Auto-fill address from the selected building"}
                  </Text>
                </View>
              </Pressable>
            ) : null}

            <SelectField
              disabled={isUsingParentAddress}
              label="Country"
              onPress={() => setAddressPicker("country")}
              placeholder="Select a country"
              value={form.country || HOME_COUNTRY}
            />

            {usesCascadingAddress ? (
              <>
                <SelectField
                  disabled={isUsingParentAddress}
                  label="Province"
                  onPress={() => setAddressPicker("province")}
                  placeholder={
                    addressDataset ? "Select a province" : "Loading provinces…"
                  }
                  value={form.province}
                />
                <SelectField
                  disabled={isUsingParentAddress || !provinceCode}
                  label="City / Municipality"
                  onPress={() => setAddressPicker("city")}
                  placeholder={
                    provinceCode
                      ? "Select a city or municipality"
                      : "Choose a province first"
                  }
                  value={form.city}
                />
                <SelectField
                  disabled={isUsingParentAddress || !cityCode}
                  label="Barangay"
                  onPress={() => setAddressPicker("barangay")}
                  placeholder={
                    cityCode ? "Select a barangay" : "Choose a city first"
                  }
                  value={form.barangay}
                />
              </>
            ) : (
              <>
                <FieldInput
                  editable={!isUsingParentAddress}
                  label="Province / State"
                  onChangeText={(v) => update("province", v)}
                  onFocus={() => {
                    focusedField.current = "province";
                    scrollToField("province");
                  }}
                  onLayout={(e: LayoutChangeEvent) => {
                    fieldY.current.province = e.nativeEvent.layout.y;
                  }}
                  placeholder="e.g. California"
                  value={form.province}
                />
                <FieldInput
                  editable={!isUsingParentAddress}
                  label="City / Municipality"
                  onChangeText={(v) => update("city", v)}
                  onFocus={() => {
                    focusedField.current = "city";
                    scrollToField("city");
                  }}
                  onLayout={(e: LayoutChangeEvent) => {
                    fieldY.current.city = e.nativeEvent.layout.y;
                  }}
                  placeholder="e.g. Los Angeles"
                  value={form.city}
                />
                <FieldInput
                  editable={!isUsingParentAddress}
                  label="Barangay / District"
                  onChangeText={(v) => update("barangay", v)}
                  onFocus={() => {
                    focusedField.current = "barangay";
                    scrollToField("barangay");
                  }}
                  onLayout={(e: LayoutChangeEvent) => {
                    fieldY.current.barangay = e.nativeEvent.layout.y;
                  }}
                  optional
                  placeholder="e.g. Downtown"
                  value={form.barangay}
                />
              </>
            )}

            <FieldInput
              editable={!isUsingParentAddress}
              label="Address line 1"
              onChangeText={(v) => update("street", v)}
              onFocus={() => {
                focusedField.current = "street";
                scrollToField("street");
              }}
              onLayout={(e: LayoutChangeEvent) => {
                fieldY.current.street = e.nativeEvent.layout.y;
              }}
              optional
              placeholder="e.g. 123 Rizal St."
              value={form.street}
            />
            <FieldInput
              editable={!isUsingParentAddress}
              label="Address line 2"
              onChangeText={(v) => update("street2", v)}
              onFocus={() => {
                focusedField.current = "street2";
                scrollToField("street2");
              }}
              onLayout={(e: LayoutChangeEvent) => {
                fieldY.current.street2 = e.nativeEvent.layout.y;
              }}
              optional
              placeholder="Unit, floor, or building name"
              value={form.street2}
            />
            <FieldInput
              editable={!isUsingParentAddress}
              keyboardType="numeric"
              label="ZIP Code"
              onChangeText={(v) => update("zipCode", v)}
              onFocus={() => {
                focusedField.current = "zipCode";
                scrollToField("zipCode");
              }}
              onLayout={(e: LayoutChangeEvent) => {
                fieldY.current.zipCode = e.nativeEvent.layout.y;
              }}
              optional
              placeholder="e.g. 1200"
              value={form.zipCode}
            />

            <AddressPickerSheet
              allowCustom
              emptyLabel="No country matches. Close this list and type it instead."
              items={countryItems}
              onClose={() => setAddressPicker(null)}
              onSelect={selectCountry}
              placeholder="Search countries"
              title="Country"
              visible={addressPicker === "country"}
            />
            <AddressPickerSheet
              allowCustom
              emptyLabel="No province matches your search."
              isLoading={!addressDataset}
              items={provinceItems}
              onClose={() => setAddressPicker(null)}
              onSelect={selectProvince}
              placeholder="Search provinces"
              title="Province"
              visible={addressPicker === "province"}
            />
            <AddressPickerSheet
              allowCustom
              emptyLabel="No city or municipality matches your search."
              isLoading={!addressDataset}
              items={cityItems}
              onClose={() => setAddressPicker(null)}
              onSelect={selectCity}
              placeholder="Search cities and municipalities"
              title="City / Municipality"
              visible={addressPicker === "city"}
            />
            <AddressPickerSheet
              allowCustom
              emptyLabel="No barangay matches your search."
              isLoading={!addressDataset}
              items={barangayItems}
              onClose={() => setAddressPicker(null)}
              onSelect={(name) => update("barangay", name)}
              placeholder="Search barangays"
              title="Barangay"
              visible={addressPicker === "barangay"}
            />
          </View>
        )}

        {/* ── STEP 1 ── Bills ──────────────────────────────────────────── */}
        {step === 1 && (
          <View>
            <View style={styles.sectionHeaderRow}>
              <SectionHeader
                eyebrow="Step 2 of 6"
                subtitle="Tap to select · tap ⓘ for details · long-press for details"
                title="Bills"
              />
              <Pressable
                accessibilityLabel="Add new bill"
                onPress={() => router.push("/bills-AddNewBill")}
                style={styles.plusButton}
              >
                <Ionicons color="#fff" name="add" size={20} />
              </Pressable>
            </View>

            {bills.length === 0 ? (
              <EmptyState
                icon="file-document-outline"
                subtitle="Tap + to create your first billing item."
                title="No bills saved"
              />
            ) : (
              bills.map((bill) => {
                const { backgroundColor, iconColor } = getUtilityIconStyle(
                  bill.utilityType,
                );
                const checked = form.billIds.includes(bill.id);
                const isSubMeter = form.subMeterBillIds.includes(bill.id);
                const parentBuilding = buildings.find(
                  (building) => building.id === form.parentBuildingId,
                );
                const alsoInParentBuilding =
                  form.type === "Unit" &&
                  Boolean(parentBuilding?.billIds.includes(bill.id));
                const isSubMeterEligible = isSubMeterCandidate({
                  propertyType: form.type,
                  billingType: bill.billingType,
                  isInParentBuilding: alsoInParentBuilding,
                });
                const fixedShareAmount = form.fixedBillShares[bill.id];
                const isFixedShare = fixedShareAmount !== undefined;
                const isFixedShareEligible = isFixedShareCandidate({
                  propertyType: form.type,
                  billingType: bill.billingType,
                  isInParentBuilding: alsoInParentBuilding,
                });
                const dueSummary = getDueDateSummary(bill);

                return (
                  <Pressable
                    key={bill.id}
                    delayLongPress={300}
                    onLongPress={() => setPreviewBill(bill)}
                    onPress={() => toggleBill(bill.id)}
                    style={[
                      styles.selectable,
                      checked && styles.selectableChecked,
                    ]}
                  >
                    <View
                      style={[
                        styles.checkbox,
                        checked && styles.checkboxChecked,
                      ]}
                    >
                      {checked && (
                        <Ionicons color="#fff" name="checkmark" size={14} />
                      )}
                    </View>

                    <View
                      style={[styles.billIconWrap, { backgroundColor }]}
                    >
                      <MaterialCommunityIcons
                        color={iconColor}
                        name={getUtilityIcon(bill.utilityType)}
                        size={28}
                      />
                    </View>

                    <View style={styles.billInfo}>
                      <View style={styles.billRow}>
                        <Text numberOfLines={1} style={styles.billName}>
                          {bill.name}
                        </Text>
                        <Text style={styles.billAmount}>
                          {bill.defaultAmount === undefined
                            ? "—"
                            : formatCurrency(bill.defaultAmount)}
                        </Text>
                      </View>
                      <Text numberOfLines={1} style={styles.billSub}>
                        {bill.billingType}
                      </Text>
                      {alsoInParentBuilding ? (
                        <View style={styles.billBadges}>
                          <View style={styles.parentBillBadge}>
                            <MaterialCommunityIcons
                              color="#4F46E5"
                              name="office-building-outline"
                              size={12}
                            />
                            <Text style={styles.parentBillBadgeText}>
                              Also in {parentBuilding?.name ?? "building"}
                            </Text>
                          </View>
                        </View>
                      ) : null}
                      {checked && isFixedShareEligible ? (
                        <View style={styles.fixedShareBlock}>
                          <Pressable
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: isFixedShare }}
                            onPress={(event) => {
                              event.stopPropagation();
                              toggleFixedShare(bill.id);
                            }}
                            style={[
                              styles.subMeterToggle,
                              isFixedShare && styles.fixedShareToggleSelected,
                            ]}
                          >
                            <MaterialCommunityIcons
                              color={isFixedShare ? "#0F766E" : "#64748B"}
                              name={
                                isFixedShare
                                  ? "checkbox-marked-circle"
                                  : "checkbox-blank-circle-outline"
                              }
                              size={15}
                            />
                            <Text
                              style={[
                                styles.subMeterToggleText,
                                isFixedShare &&
                                  styles.subMeterToggleTextSelected,
                              ]}
                            >
                              Pays fixed share
                            </Text>
                          </Pressable>
                          {isFixedShare ? (
                            <Pressable
                              onPress={(event) => event.stopPropagation()}
                              style={styles.fixedShareAmountRow}
                            >
                              <Text style={styles.fixedShareCurrency}>
                                {getActiveCurrency().symbol}
                              </Text>
                              <FixedShareInput
                                onChange={(amount) =>
                                  setFixedShareAmount(bill.id, amount)
                                }
                                value={fixedShareAmount}
                              />
                              <Text style={styles.fixedShareHint}>
                                per month
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}

                      {checked && isSubMeterEligible ? (
                        <Pressable
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: isSubMeter }}
                          onPress={(event) => {
                            event.stopPropagation();
                            toggleSubMeterBill(bill.id);
                          }}
                          style={[
                            styles.subMeterToggle,
                            isSubMeter && styles.subMeterToggleSelected,
                          ]}
                        >
                          <MaterialCommunityIcons
                            color={isSubMeter ? "#0F766E" : "#64748B"}
                            name={
                              isSubMeter
                                ? "checkbox-marked-circle"
                                : "checkbox-blank-circle-outline"
                            }
                            size={15}
                          />
                          <Text
                            style={[
                              styles.subMeterToggleText,
                              isSubMeter && styles.subMeterToggleTextSelected,
                            ]}
                          >
                            Sub-meter
                          </Text>
                        </Pressable>
                      ) : null}
                      <View style={styles.billFooter}>
                        <Text numberOfLines={1} style={styles.billFooterText}>
                          {bill.displayUnit || "No display unit"} · {dueSummary}
                        </Text>
                        <View style={styles.duePill}>
                          <Text style={styles.duePillText}>
                            {bill.dueDateType}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <Pressable
                      hitSlop={8}
                      onPress={() => setPreviewBill(bill)}
                      style={styles.infoBtn}
                    >
                      <Ionicons
                        color="#8b9bb0"
                        name="information-circle-outline"
                        size={20}
                      />
                    </Pressable>
                  </Pressable>
                );
              })
            )}
          </View>
        )}

        {/* ── STEP 2 ── Tenants ────────────────────────────────────────── */}
        {step === 2 && (
          <View>
            <View style={styles.sectionHeaderRow}>
              <SectionHeader
                eyebrow="Step 3 of 6"
                subtitle="Tap to select · tap ⓘ for details"
                title="Tenants"
              />
              <Pressable
                accessibilityLabel="Add new tenant"
                onPress={() => router.push("/tenants-AddNewTenants")}
                style={styles.plusButton}
              >
                <Ionicons color="#fff" name="add" size={20} />
              </Pressable>
            </View>

            {tenants.length === 0 ? (
              <EmptyState
                icon="account-group-outline"
                subtitle="Tap + to create your first tenant."
                title="No tenants saved"
              />
            ) : (
              tenants.map((tenant) => {
                const checked = form.tenantIds.includes(tenant.id);
                const statusBg =
                  tenant.tenantStatus === "Active"
                    ? "#e3f8f0"
                    : tenant.tenantStatus === "Inactive"
                      ? "#fff1dd"
                      : "#eef0ff";
                const statusColor =
                  tenant.tenantStatus === "Active"
                    ? "#009a61"
                    : tenant.tenantStatus === "Inactive"
                      ? "#d96a00"
                      : "#5146e5";

                return (
                  <Pressable
                    key={tenant.id}
                    delayLongPress={300}
                    onLongPress={() => setPreviewTenant(tenant)}
                    onPress={() => toggleTenant(tenant.id)}
                    style={[
                      styles.selectable,
                      checked && styles.selectableChecked,
                    ]}
                  >
                    <View
                      style={[
                        styles.checkbox,
                        checked && styles.checkboxChecked,
                      ]}
                    >
                      {checked && (
                        <Ionicons color="#fff" name="checkmark" size={14} />
                      )}
                    </View>

                    {tenant.photo ? (
                      <Image
                        source={{
                          uri: resolvePhotoUri(tenant.photo) ?? tenant.photo,
                        }}
                        style={styles.tenantAvatar}
                      />
                    ) : (
                      <View style={styles.tenantAvatarPlaceholder}>
                        <Text style={styles.tenantAvatarText}>
                          {`${tenant.firstName[0] ?? ""}${tenant.lastName[0] ?? ""}`}
                        </Text>
                      </View>
                    )}

                    <View style={styles.tenantInfo}>
                      <Text numberOfLines={1} style={styles.tenantName}>
                        {getTenantName(tenant)}
                      </Text>
                      <View style={styles.tenantMeta}>
                        <View
                          style={[
                            styles.tenantStatusPill,
                            { backgroundColor: statusBg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.tenantStatusText,
                              { color: statusColor },
                            ]}
                          >
                            {tenant.tenantStatus}
                          </Text>
                        </View>
                        <Text style={styles.tenantPhone}>{tenant.phone}</Text>
                      </View>
                      <Text numberOfLines={1} style={styles.tenantEmail}>
                        {tenant.email || "No email"}
                      </Text>
                    </View>

                    <Pressable
                      hitSlop={8}
                      onPress={() => setPreviewTenant(tenant)}
                      style={styles.infoBtn}
                    >
                      <Ionicons
                        color="#8b9bb0"
                        name="information-circle-outline"
                        size={20}
                      />
                    </Pressable>
                  </Pressable>
                );
              })
            )}
          </View>
        )}

        {/* ── STEP 3 ── Contracts ──────────────────────────────────────── */}
        {step === 3 && (
          <View>
            <SectionHeader
              eyebrow="Step 4 of 6"
              subtitle="Set each selected tenant's lease and rent, or skip it"
              title="Contracts"
            />

            <PropertyContractsStep
              noContractNeeded={noContractNeeded}
              onChange={updateContract}
              onFieldFocus={revealFocusedInput}
              onToggleNoContract={setNoContractNeeded}
              tenants={selectedTenants}
              valuesFor={contractFor}
            />
          </View>
        )}

        {/* ── STEP 4 ── Photos ─────────────────────────────────────────── */}
        {step === 4 && (
          <View>
            <SectionHeader
              eyebrow="Step 5 of 6"
              subtitle="The first photo is used as the cover image"
              title="Photos"
            />

            <View style={styles.photoGrid}>
              {form.photos.map((photo, index) => (
                <View key={`${photo}-${index}`} style={styles.photoTile}>
                  <Image
                    source={{ uri: resolvePhotoUri(photo) ?? photo }}
                    style={styles.photoTileImage}
                  />
                  {index === 0 ? (
                    <View style={styles.photoCoverBadge}>
                      <Text style={styles.photoCoverText}>Cover</Text>
                    </View>
                  ) : null}
                  <Pressable
                    accessibilityLabel={`Remove photo ${index + 1}`}
                    hitSlop={6}
                    onPress={() => removePhoto(index)}
                    style={styles.photoRemove}
                  >
                    <Ionicons color="#fff" name="close" size={13} />
                  </Pressable>
                </View>
              ))}

              <Pressable
                accessibilityLabel="Add photo"
                onPress={choosePhotoSource}
                style={styles.photoAdd}
              >
                <Ionicons color="#5041df" name="camera-outline" size={22} />
                <Text style={styles.photoAddText}>Add photo</Text>
              </Pressable>
            </View>

            <Text style={styles.photoHint}>
              {form.photos.length
                ? `${form.photos.length} photo${form.photos.length !== 1 ? "s" : ""} added · tap × to remove`
                : "Take a photo with the camera or choose one from your library."}
            </Text>
          </View>
        )}

        {/* ── STEP 5 ── Summary ────────────────────────────────────────── */}
        {step === 5 && (
          <View>
            <SectionHeader
              eyebrow="Step 6 of 6"
              subtitle="Review the details before saving"
              title="Summary"
            />

            <View style={styles.summaryCard}>
              <SummarySection title="Property Information">
                <SummaryRow label="Name" value={form.name || "—"} />
                <SummaryRow label="Type" value={form.type} />
                {form.type === "Unit" && (
                  <SummaryRow
                    label="Parent Building"
                    value={
                      buildings.find((b) => b.id === form.parentBuildingId)
                        ?.name ?? "—"
                    }
                  />
                )}
              </SummarySection>

              <View style={styles.summaryDivider} />

              <SummarySection title="Address">
                {form.street ? (
                  <SummaryRow label="Address line 1" value={form.street} />
                ) : null}
                {form.street2 ? (
                  <SummaryRow label="Address line 2" value={form.street2} />
                ) : null}
                {form.barangay ? (
                  <SummaryRow label="Barangay" value={form.barangay} />
                ) : null}
                <SummaryRow label="City" value={form.city || "—"} />
                <SummaryRow label="Province" value={form.province || "—"} />
                {form.zipCode ? (
                  <SummaryRow label="ZIP" value={form.zipCode} />
                ) : null}
                <SummaryRow label="Country" value={form.country || "—"} />
              </SummarySection>

              <View style={styles.summaryDivider} />

              <SummarySection
                title={`Bills (${form.billIds.length} selected)`}
              >
                {form.billIds.length === 0 ? (
                  <Text style={styles.summaryNone}>No bills linked</Text>
                ) : (
                  bills
                    .filter((b) => form.billIds.includes(b.id))
                    .map((b) => (
                      <SummaryRow
                        key={b.id}
                        label={b.name}
                        value={b.utilityType}
                      />
                    ))
                )}
              </SummarySection>

              <View style={styles.summaryDivider} />

              <SummarySection
                title={`Tenants (${form.tenantIds.length} selected)`}
              >
                {form.tenantIds.length === 0 ? (
                  <Text style={styles.summaryNone}>No tenants linked</Text>
                ) : (
                  tenants
                    .filter((t) => form.tenantIds.includes(t.id))
                    .map((t) => (
                      <SummaryRow
                        key={t.id}
                        label={getTenantName(t)}
                        value={t.tenantStatus}
                      />
                    ))
                )}
              </SummarySection>

              <View style={styles.summaryDivider} />

              <SummarySection
                title={`Contracts (${
                  noContractNeeded
                    ? "skipped"
                    : `${selectedTenants.length} set`
                })`}
              >
                {selectedTenants.length === 0 ? (
                  <Text style={styles.summaryNone}>No tenants selected</Text>
                ) : noContractNeeded ? (
                  <Text style={styles.summaryNone}>
                    No contract needed for the selected tenants
                  </Text>
                ) : (
                  selectedTenants.map((tenant) => {
                    const contract = contractFor(tenant.id);
                    const rent = parseAmount(contract.monthlyRent);
                    return (
                      <SummaryRow
                        key={tenant.id}
                        label={getTenantName(tenant)}
                        value={
                          rent > 0
                            ? `${contract.leaseType} · ${formatCurrency(rent)}`
                            : contract.leaseType
                        }
                      />
                    );
                  })
                )}
              </SummarySection>

              <View style={styles.summaryDivider} />

              <SummarySection title={`Photos (${form.photos.length})`}>
                {form.photos.length === 0 ? (
                  <Text style={styles.summaryNone}>No photos added</Text>
                ) : (
                  <ScrollView
                    horizontal
                    contentContainerStyle={styles.summaryPhotos}
                    showsHorizontalScrollIndicator={false}
                  >
                    {form.photos.map((photo, index) => (
                      <Image
                        key={`${photo}-${index}`}
                        source={{ uri: resolvePhotoUri(photo) ?? photo }}
                        style={styles.summaryPhoto}
                      />
                    ))}
                  </ScrollView>
                )}
              </SummarySection>
            </View>

            <Pressable
              disabled={isSaving}
              onPress={() => void save()}
              style={[styles.saveBtn, isSaving && styles.disabled]}
            >
              <Text style={styles.saveBtnText}>
                {isSaving
                  ? "Saving…"
                  : id
                    ? "Save Changes"
                    : "Create Property"}
              </Text>
            </Pressable>

            {id ? (
              <Pressable onPress={remove} style={styles.deleteBtn}>
                <Ionicons color="#cc4040" name="trash-outline" size={17} />
                <Text style={styles.deleteBtnText}>Delete property</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        <View style={{ height: 24 }} />
      </ScrollView>
        </View>

      {/* ── Bottom navigation buttons ────────────────────────────────────── */}
      <View style={styles.nav}>
        <Pressable
          disabled={step === 0}
          onPress={goBack}
          style={[styles.navBtn, styles.navBack, step === 0 && styles.disabled]}
        >
          <Ionicons color="#334155" name="arrow-back" size={18} />
          <Text style={styles.navBackText}>Back</Text>
        </Pressable>

        {step < 5 ? (
          <Pressable onPress={goNext} style={[styles.navBtn, styles.navNext]}>
            <Text style={styles.navNextText}>Next</Text>
            <Ionicons color="#fff" name="arrow-forward" size={18} />
          </Pressable>
        ) : null}
      </View>
      </KeyboardAvoidingView>

      {/* Modals */}
      <BillDetailModal
        bill={previewBill}
        onClose={() => setPreviewBill(null)}
      />
      <TenantDetailModal
        tenant={previewTenant}
        onClose={() => setPreviewTenant(null)}
      />
    </SafeAreaView>
  );
}

// ─── Shared sub-components ────────────────────────────────────────────────────

function SummarySection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.summarySection}>
      <Text style={styles.summarySectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text numberOfLines={2} style={styles.summaryValue}>
        {value}
      </Text>
    </View>
  );
}

function FixedShareInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState(value > 0 ? String(value) : "");

  return (
    <TextInput
      accessibilityLabel="Fixed share amount"
      className="h-12 w-24 rounded-lg border border-[#dfe7f0] bg-white px-2 text-sm text-[#1b2e49]"
      keyboardType="decimal-pad"
      onChangeText={(next) => {
        setText(next);
        onChange(parseAmount(next));
      }}
      onPressIn={(event) => event.stopPropagation()}
      placeholder="0.00"
      placeholderTextColor="#94A3B8"
      value={text}
    />
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe: { backgroundColor: "#f7f9fc", flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },

  // Progress bar
  progress: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e4eaf2",
  },
  progressItem: { flex: 1, alignItems: "center", gap: 4 },
  progressDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#e4eaf2",
    alignItems: "center",
    justifyContent: "center",
  },
  progressDotActive: { backgroundColor: "#5041df" },
  progressDotDone:   { backgroundColor: "#0f766e" },
  progressDotText:   { color: "#8b9bb0", fontSize: 12, fontWeight: "700" },
  progressDotTextActive: { color: "#fff" },
  progressLabel:       { color: "#8b9bb0", fontSize: 9, fontWeight: "600", textAlign: "center" },
  progressLabelActive: { color: "#5041df", fontWeight: "800" },

  // Editable step tabs
  stepTabsWrap: {
    backgroundColor: "#fff",
    borderBottomColor: "#e4eaf2",
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stepTabs: { gap: 6 },
  stepTab: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stepTabActive: { backgroundColor: "#5041df" },
  stepTabText: { color: "#526986", fontSize: 12, fontWeight: "700" },
  stepTabTextActive: { color: "#fff", fontWeight: "800" },

  // Section header
  sectionHead: { marginBottom: 20 },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  eyebrow: {
    color: "#637b99",
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 2,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  title:    { color: "#0d162a", fontSize: 24, fontWeight: "800" },
  subtitle: { color: "#637b99", fontSize: 13, marginTop: 3 },
  sectionSub: {
    color: "#0d162a",
    fontSize: 15,
    fontWeight: "800",
    marginBottom: 12,
    marginTop: 4,
  },

  inputLocked: {
    backgroundColor: "#f0f4f9",
    borderColor: "#dfe7f0",
    color: "#7890ae",
  },
  lockedText: { color: "#7890ae" },

  // "Use parent address" row
  useParentRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#eef9f5",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#b8e8d8",
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
    gap: 12,
  },
  useParentCheckbox: {
    // slightly larger than inner checkboxes to stand out
    width: 26,
    height: 26,
    borderRadius: 8,
    flexShrink: 0,
  },
  useParentText: { flex: 1 },
  useParentLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0d4f38",
    marginBottom: 2,
  },
  useParentSub: { fontSize: 11, color: "#3d7a62" },

  // Form fields
  field:    { marginBottom: 14 },
  label:    { color: "#29466c", fontSize: 12, fontWeight: "700", marginBottom: 6 },
  optional: { color: "#8b9bb0", fontWeight: "400" },
  input: {
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 13,
    borderWidth: 1,
    color: "#1b2e49",
    fontSize: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  select: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 45,
    paddingHorizontal: 13,
  },
  selectText:  { color: "#1b2e49", flex: 1, fontSize: 14, marginRight: 10 },
  placeholder: { color: "#96a4b7", flex: 1, fontSize: 14, marginRight: 10 },
  dropdown: {
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 13,
    borderWidth: 1,
    marginTop: 6,
    overflow: "hidden",
  },
  option: {
    borderBottomColor: "#f0f3f7",
    borderBottomWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  optionText: { color: "#1b2e49", fontSize: 13 },

  // Plus button
  plusButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#5041df",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
    flexShrink: 0,
  },

  // Selectable item (bill / tenant)
  selectable: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e4eaf2",
    marginBottom: 10,
    padding: 10,
    overflow: "hidden",
  },
  selectableChecked: {
    borderColor: "#99dfd1",
    backgroundColor: "#eefbf8",
  },

  // Checkbox
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: "#c4d0e0",
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
    flexShrink: 0,
  },
  checkboxChecked: {
    backgroundColor: "#0f766e",
    borderColor: "#0f766e",
  },

  // Bill card inner
  billIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  billInfo:       { flex: 1, paddingLeft: 10 },
  billRow:        { flexDirection: "row", alignItems: "center" },
  billName:       { flex: 1, fontSize: 14, fontWeight: "700", color: "#0d162a" },
  billAmount:     { fontSize: 13, fontWeight: "700", color: "#0d162a", marginLeft: 6 },
  billSub:        { fontSize: 12, color: "#526986", marginTop: 2 },
  billBadges:     { flexDirection: "row", marginTop: 5 },
  parentBillBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 10,
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: "100%",
  },
  parentBillBadgeText: {
    color: "#4F46E5",
    fontSize: 10,
    fontWeight: "700",
    flexShrink: 1,
  },
  subMeterToggle: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 6,
    paddingVertical: 2,
  },
  subMeterToggleSelected: { backgroundColor: "#D1FAE5", borderRadius: 10, paddingHorizontal: 7 },
  subMeterToggleText: { color: "#64748B", fontSize: 11, fontWeight: "600" },
  subMeterToggleTextSelected: { color: "#0F766E" },
  fixedShareBlock: { alignSelf: "stretch", marginTop: 2 },
  fixedShareToggleSelected: {
    backgroundColor: "#E0F2FE",
    borderRadius: 10,
    paddingHorizontal: 7,
  },
  fixedShareAmountRow: {
    alignItems: "center",
    alignSelf: "stretch",
    flexDirection: "row",
    gap: 6,
    marginTop: 4,
  },
  fixedShareCurrency: { color: "#0d162a", fontSize: 12, fontWeight: "700" },
  fixedShareHint: { color: "#7c8ba1", fontSize: 10 },
  billFooter:     { flexDirection: "row", alignItems: "center", marginTop: 4 },
  billFooterText: { flex: 1, fontSize: 10, color: "#8b9bb0" },
  duePill:        { backgroundColor: "#eff6ff", borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  duePillText:    { fontSize: 9, fontWeight: "600", color: "#2563eb" },

  // Tenant card inner
  tenantAvatar: { width: 48, height: 48, borderRadius: 15, flexShrink: 0 },
  tenantAvatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: "#6548ee",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  tenantAvatarText:  { color: "#fff", fontSize: 14, fontWeight: "800" },
  tenantInfo:        { flex: 1, paddingLeft: 10 },
  tenantName:        { fontSize: 14, fontWeight: "700", color: "#0d162a", marginBottom: 4 },
  tenantMeta:        { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 2 },
  tenantStatusPill:  { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  tenantStatusText:  { fontSize: 10, fontWeight: "700" },
  tenantPhone:       { fontSize: 12, color: "#526986" },
  tenantEmail:       { fontSize: 11, color: "#8495aa" },

  // Info button
  infoBtn: { paddingLeft: 8, flexShrink: 0 },

  // Photos
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 10 },
  photoTile: {
    width: 96,
    height: 96,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#e9eef5",
  },
  photoTileImage: { height: "100%", width: "100%" },
  photoCoverBadge: {
    position: "absolute",
    left: 6,
    bottom: 6,
    backgroundColor: "rgba(13,22,42,0.72)",
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  photoCoverText: { color: "#fff", fontSize: 9, fontWeight: "700" },
  photoRemove: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(13,22,42,0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
  photoAdd: {
    width: 96,
    height: 96,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#b9c2f0",
    backgroundColor: "#f3f4ff",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  photoAddText: { color: "#5041df", fontSize: 11, fontWeight: "700" },
  photoHint: { color: "#637b99", fontSize: 12, lineHeight: 17 },

  // Empty state
  emptyState:    { alignItems: "center", paddingVertical: 48, paddingHorizontal: 24 },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle:    { fontSize: 16, fontWeight: "700", color: "#0d162a", marginBottom: 6 },
  emptySubtitle: { fontSize: 13, color: "#637b99", textAlign: "center" },

  // Summary
  summaryCard: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e4eaf2",
    padding: 16,
    marginBottom: 16,
  },
  summarySection:      { paddingVertical: 4 },
  summarySectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#5041df",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  summaryRow:    { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 },
  summaryLabel:  { fontSize: 13, color: "#637b99", flex: 1 },
  summaryValue:  { fontSize: 13, fontWeight: "600", color: "#0d162a", flex: 2, textAlign: "right" },
  summaryDivider:{ height: 1, backgroundColor: "#eef1f6", marginVertical: 10 },
  summaryNone:   { fontSize: 13, color: "#8b9bb0", fontStyle: "italic" },
  summaryPhotos: { flexDirection: "row", gap: 8, paddingVertical: 2 },
  summaryPhoto:  { width: 64, height: 64, borderRadius: 12 },

  // Save / delete
  saveBtn:      { backgroundColor: "#5041df", borderRadius: 15, paddingVertical: 14, alignItems: "center", marginBottom: 10 },
  disabled:     { opacity: 0.6 },
  saveBtnText:  { color: "#fff", fontSize: 14, fontWeight: "800" },
  deleteBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderColor: "#f0b5b5",
    borderRadius: 15,
    borderWidth: 1,
    paddingVertical: 12,
    marginTop: 4,
  },
  deleteBtnText: { color: "#cc4040", fontSize: 13, fontWeight: "800" },

  // Bottom nav
  nav: {
    flexDirection: "row",
    padding: 12,
    paddingBottom: 16,
    gap: 10,
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderTopColor: "#e4eaf2",
  },
  navBtn:      { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 18 },
  navBack:     { borderWidth: 1, borderColor: "#dfe7f0", backgroundColor: "#f7f9fc" },
  navBackText: { color: "#334155", fontSize: 14, fontWeight: "700" },
  navNext:     { flex: 1, justifyContent: "center", backgroundColor: "#5041df" },
  navNextText: { color: "#fff", fontSize: 14, fontWeight: "700" },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(4,10,24,0.72)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: 36,
    alignItems: "center",
  },
  modalIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0d162a",
    marginBottom: 4,
    textAlign: "center",
  },
  modalSub:    { fontSize: 13, color: "#637b99", marginBottom: 6 },
  modalAmount: { fontSize: 24, fontWeight: "800", color: "#5041df", marginBottom: 12 },
  modalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignSelf: "stretch",
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#eef1f6",
  },
  modalLabel: { fontSize: 13, color: "#637b99" },
  modalValue: { fontSize: 13, fontWeight: "600", color: "#0d162a" },
  modalClose: {
    marginTop: 20,
    backgroundColor: "#5041df",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 36,
  },
  modalCloseText: { color: "#fff", fontSize: 14, fontWeight: "700" },

  // Tenant modal extras
  tenantModalPhoto: { width: 80, height: 80, borderRadius: 24, marginBottom: 10 },
  tenantModalAvatar: {
    width: 80,
    height: 80,
    borderRadius: 24,
    backgroundColor: "#6548ee",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  tenantModalAvatarText: { fontSize: 24, fontWeight: "800", color: "#fff" },
  statusPill:     { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 12 },
  statusPillText: { fontSize: 11, fontWeight: "700" },
});

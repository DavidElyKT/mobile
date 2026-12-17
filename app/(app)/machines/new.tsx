import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Feather } from '@expo/vector-icons';
import { useDatabase } from '@nozbe/watermelondb/hooks';
import { Q } from '@nozbe/watermelondb';
import { useRecord, useQuery } from '@/db/hooks';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useDemoMode } from '@/context/DemoModeContext';
import { enqueuePhoto } from '@/services/photoQueue';
import { Colors } from '@/constants/Colors';
import PhotoPicker from '@/components/PhotoPicker';
import ModelShots from '@/components/ModelShots';
import { saveModelPhotos, NO_SHOTS, type SupplementaryShots } from '@/services/modelPhotos';
import DemoModeBlocked from '@/components/DemoModeBlocked';
import { isDemoSite } from '@/utils/demoMode';
import Machine from '@/db/models/Machine.model';
import Assembly from '@/db/models/Assembly.model';
import Site from '@/db/models/Site.model';
import FloorPlan from '@/db/models/FloorPlan.model';
import { useMachineSuggestions, filterSuggestions, normalizeEntry } from '@/hooks/useMachineSuggestions';
import MachineCategoryField from '@/components/MachineCategoryField';
import { useCategoryCandidates } from '@/services/hseGuidance';
import { suggestCategories } from '@/services/categorySuggest';
import { matchCategory } from '@/services/hseGuidance';
import FocusWizardModal, { type FocusWizardModalRef, type WizardStep, type WizardSuggestion } from '@/components/FocusWizardModal';
import PhotoAnnotationModal from '@/components/PhotoAnnotationModal';
import { findSimilarMachines } from '@/utils/machineNameMatch';
import { useSingleFlight } from '@/hooks/useSingleFlight';

export default function NewMachineScreen() {
  const router = useRouter();
  const { assembly_id } = useLocalSearchParams<{ assembly_id: string }>();
  const db = useDatabase();
  const { isDemoMode } = useDemoMode();
  const [blockedByDemoMode, setBlockedByDemoMode] = useState(false);
  // The three supplementary angles for a 3D proxy. Held here until the
  // sub-machine exists, because there is nothing to attach them to until it does.
  const [modelShots, setModelShots] = useState<SupplementaryShots>(NO_SHOTS);
  const [nameRef, setNameRef] = useState('');
  const [machineCategory, setMachineCategory] = useState('');
  const [machineUse, setMachineUse] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [description, setDescription] = useState('');
  const [pictureUrl, setPictureUrl] = useState<string | null>(null);
  const [nameplateUrl, setNameplateUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const singleFlight = useSingleFlight();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [savedName, setSavedName] = useState('');
  const [savedMachineId, setSavedMachineId] = useState<string | null>(null);
  const [focusModeOpen, setFocusModeOpen] = useState(false);
  const wizardRef = useRef<FocusWizardModalRef>(null);
  const pendingCompleteRef = useRef(false);
  const [pendingAnnotation, setPendingAnnotation] = useState<
    | { source: 'wizard'; uri: string; key: string }
    | { source: 'form'; uri: string; field: 'pictureUrl' | 'nameplateUrl' }
    | null
  >(null);
  const assembly = useRecord<Assembly>(db.get<Assembly>('assemblies'), assembly_id);
  const floorPlans = useQuery<FloorPlan>(
    db.get<FloorPlan>('floor_plans').query(Q.where('site_id', assembly?.siteId ?? '')),
    [assembly?.siteId],
  );
  const hasFloorPlans = floorPlans.length > 0;
  const siblingMachines = useQuery<Machine>(
    db.get<Machine>('machines').query(Q.where('assembly_id', assembly_id ?? '')),
    [assembly_id],
  );

  // Resolves true to carry on creating. A near-match offers to open the
  // existing sub-machine instead, so its photos land on the right record.
  function confirmNotDuplicate(name: string): Promise<boolean> {
    const matches = findSimilarMachines(name, siblingMachines);
    if (!matches.length) return Promise.resolve(true);
    const first = matches[0];
    const describe = (m: Machine) =>
      m.description ? `${m.machineNameReference} – ${m.description}` : m.machineNameReference;
    const message = matches.length === 1
      ? `${describe(first)} is already on this asset. To add photos or details to it, open it instead.`
      : `These are already on this asset:\n${matches.slice(0, 4).map(describe).join('\n')}\n\nTo add photos or details to one, open it instead.`;
    return new Promise(resolve => {
      Alert.alert('Already on this asset?', message, [
        { text: 'Back', style: 'cancel', onPress: () => resolve(false) },
        {
          text: `Open ${first.machineNameReference}`,
          onPress: () => {
            resolve(false);
            setFocusModeOpen(false);
            router.replace({ pathname: '/(app)/machines/[id]', params: { id: first.id } });
          },
        },
        { text: 'Create new anyway', onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) });
    });
  }

  async function handleWizardBeforeNext(stepKey: string, data: Record<string, any>): Promise<boolean> {
    if (stepKey !== 'machineNameReference') return true;
    return confirmNotDuplicate((data.machineNameReference || '').trim());
  }

  const { categorySuggestions, useSuggestions } = useMachineSuggestions(db, machineCategory);

  // Focus Mode ranks the same way as the form field (services/categorySuggest.ts).
  const categoryCandidates = useCategoryCandidates(categorySuggestions);
  const visibleUseSuggestions = useMemo(
    () => filterSuggestions(machineUse, useSuggestions),
    [machineUse, useSuggestions],
  );

  const machineFocusSteps = useMemo<WizardStep[]>(() => [
    {
      key: 'machineNameReference',
      type: 'text',
      question: 'What is this machine called?',
      placeholder: 'e.g. CNC Lathe 1',
      required: true,
    },
    {
      key: 'machineCategory',
      type: 'text',
      question: 'What category of machine is this?',
      placeholder: 'e.g. Conveyor, Press, Lathe',
      getSuggestions: (value): WizardSuggestion[] =>
        suggestCategories(value, categoryCandidates).map(s => ({
          label: s.kind === 'alias' && s.typeName ? `${s.label} → ${s.typeName}` : s.label,
          apply: () => ({ machineCategory: s.label }),
        })),
    },
    {
      key: 'machineUse',
      type: 'text',
      question: 'What does this machine do?',
      placeholder: 'e.g. Cutting sheet, pallet handling',
      getSuggestions: (value): WizardSuggestion[] =>
        filterSuggestions(value, useSuggestions).map(s => ({ label: s })),
    },
    {
      key: 'manufacturer',
      type: 'text',
      question: 'Who is the manufacturer?',
      placeholder: 'e.g. Mazak',
      skippable: true,
    },
    {
      key: 'model',
      type: 'text',
      question: 'What is the model?',
      placeholder: 'e.g. QT-200',
      skippable: true,
    },
    {
      key: 'serialNumber',
      type: 'text',
      question: 'Serial number?',
      placeholder: 'Optional',
      skippable: true,
    },
    {
      key: 'description',
      type: 'multiline',
      question: 'Anything else to note about this machine?',
      placeholder: 'Optional description',
      skippable: true,
    },
    {
      key: 'pictureUrl',
      type: 'photo',
      question: 'Take a photo of the machine',
      photoLabel: 'Machine Photo',
      skippable: true,
    },
    // The three supplementary angles for a 3D proxy, immediately after the
    // machine photo — which IS the front view. All skippable: most machines
    // never get a mesh, and the ones that do are decided at the desk.
    {
      key: 'modelLeftUrl',
      type: 'photo',
      question: 'Step left and take another',
      subtext: 'Optional. Extra angles let a 3D model be built from these photos.',
      photoLabel: 'Left',
      skippable: true,
    },
    {
      key: 'modelRightUrl',
      type: 'photo',
      question: 'Now from the right',
      photoLabel: 'Right',
      skippable: true,
    },
    {
      key: 'modelRearUrl',
      type: 'photo',
      question: 'And the back, if you can reach it',
      subtext: 'The side the isolator is usually on — a model that never sees it invents it.',
      photoLabel: 'Back',
      skippable: true,
    },
    {
      key: 'nameplateUrl',
      type: 'photo',
      question: 'Take a photo of the nameplate',
      subtext: 'Captures manufacturer, model, and serial number for the record.',
      photoLabel: 'Nameplate Photo',
      skippable: true,
    },
    ...(hasFloorPlans ? [{
      key: '_location',
      type: 'location' as const,
      question: 'Where is this sub-machine?',
      subtext: 'Mark its position on the floor plan.',
    }] : []),
  ], [categoryCandidates, useSuggestions, hasFloorPlans]);

  // Wizard keys whose photos are GEOMETRY rather than evidence. They go
  // straight back into the wizard without the annotation modal: a drawn arrow
  // becomes a shape on the mesh.
  const MODEL_SHOT_KEYS = new Set(['modelLeftUrl', 'modelRightUrl', 'modelRearUrl']);

  async function handleWizardPhotoRequest(type: 'camera' | 'library', key: string) {
    wizardRef.current?.skipNextReset();
    setFocusModeOpen(false);
    await new Promise(resolve => setTimeout(resolve, 400));
    try {
      let result: ImagePicker.ImagePickerResult;
      if (type === 'camera') {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission required', 'Camera access is needed to take a photo.');
          setFocusModeOpen(true);
          return;
        }
        result = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.85 });
      } else {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission required', 'Photo library access is needed.');
          setFocusModeOpen(true);
          return;
        }
        result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.85 });
      }
      if (!result.canceled && result.assets[0]) {
        const dir = FileSystem.documentDirectory + 'pending_photos/';
        const info = await FileSystem.getInfoAsync(dir);
        if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
        const localUri = dir + `photo_${Date.now()}.jpg`;
        await FileSystem.copyAsync({ from: result.assets[0].uri, to: localUri });
        if (MODEL_SHOT_KEYS.has(key)) {
          setFocusModeOpen(true);
          setTimeout(() => wizardRef.current?.injectPhoto(key, localUri), 150);
        } else {
          // Show annotation before reopening the wizard
          setPendingAnnotation({ source: 'wizard', uri: localUri, key });
        }
      } else {
        setFocusModeOpen(true);
      }
    } catch (e: any) {
      Alert.alert('Photo error', e.message);
      setFocusModeOpen(true);
    }
  }

  function handleAnnotationDone(annotatedUri: string) {
    const pending = pendingAnnotation;
    if (!pending) return;
    setPendingAnnotation(null);
    if (pending.source === 'wizard') {
      setFocusModeOpen(true);
      setTimeout(() => wizardRef.current?.injectPhoto(pending.key, annotatedUri), 150);
    } else {
      if (pending.field === 'pictureUrl') setPictureUrl(annotatedUri);
      else setNameplateUrl(annotatedUri);
    }
  }

  function handleAnnotationCancel() {
    const pending = pendingAnnotation;
    setPendingAnnotation(null);
    if (pending?.source === 'wizard') setFocusModeOpen(true);
  }

  async function createMachineRecord(wizardData: Record<string, any>): Promise<Machine> {
    const newMachine = await db.write(async () => {
      return await db.get<Machine>('machines').create(m => {
        m.assemblyId = assembly_id;
        m.machineNameReference = (wizardData.machineNameReference || '').trim();
        m.machineCategory = normalizeEntry(wizardData.machineCategory || '') || null;
        m.machineUse = normalizeEntry(wizardData.machineUse || '') || null;
        m.manufacturer = (wizardData.manufacturer || '').trim();
        m.model = (wizardData.model || '').trim();
        m.serialNumber = (wizardData.serialNumber || '').trim();
        m.description = (wizardData.description || '').trim();
        m.pictureUrl = wizardData.pictureUrl || null;
        m.nameplatePhotoUrl = wizardData.nameplateUrl || null;
        m.isSynced = false;
      });
    });
    if (wizardData.pictureUrl?.startsWith('file://')) {
      await enqueuePhoto({ localUri: wizardData.pictureUrl, collection: 'machines', recordId: newMachine.id, field: 'picture_url' });
    }
    if (wizardData.nameplateUrl?.startsWith('file://')) {
      await enqueuePhoto({ localUri: wizardData.nameplateUrl, collection: 'machines', recordId: newMachine.id, field: 'nameplate_photo_url' });
    }
    await saveModelPhotos(
      db,
      { assemblyId: newMachine.assemblyId, machineId: newMachine.id },
      {
        left: wizardData.modelLeftUrl || null,
        right: wizardData.modelRightUrl || null,
        rear: wizardData.modelRearUrl || null,
      },
    );
    return newMachine;
  }

  async function handleFocusSave(wizardData: Record<string, any>): Promise<void> {
    const newMachine = await createMachineRecord(wizardData);
    setSavedMachineId(newMachine.id);
    setSavedName((wizardData.machineNameReference || '').trim());
  }

  async function handleLocationRequest(wizardData: Record<string, any>) {
    setFocusModeOpen(false);
    try {
      const newMachine = await createMachineRecord(wizardData);
      const machineName = (wizardData.machineNameReference || '').trim();
      setSavedMachineId(newMachine.id);
      setSavedName(machineName);
      const fps = floorPlans;
      if (fps.length === 0) {
        // No floor plans — skip straight to success screen inside focus mode
        wizardRef.current?.completeWithSuccess();
        setFocusModeOpen(true);
        return;
      }
      // Navigate to floor plan editor with push (not replace) so we can return.
      // useFocusEffect below detects the return and reopens the wizard on success.
      pendingCompleteRef.current = true;
      const navigate = (fpId: string) => router.push({
        pathname: '/(app)/floor-plans/[id]',
        params: { id: fpId, entity_id: newMachine.id, entity_type: 'machine', entity_name: machineName },
      });
      if (fps.length === 1) {
        navigate(fps[0].id);
      } else {
        Alert.alert(
          'Choose Floor Plan',
          'Which floor plan should this sub-machine be marked on?',
          [
            ...fps.map(fp => ({ text: fp.name, onPress: () => navigate(fp.id) })),
            {
              text: 'Cancel', style: 'cancel' as const,
              onPress: () => {
                pendingCompleteRef.current = false;
                wizardRef.current?.completeWithSuccess();
                setFocusModeOpen(true);
              },
            },
          ],
        );
      }
    } catch (e: any) {
      pendingCompleteRef.current = false;
      Alert.alert('Save failed', e.message);
      setFocusModeOpen(true);
    }
  }

  // When the user returns from the floor plan editor after a focus-mode location save,
  // reopen the wizard on the success screen (record was already saved in handleLocationRequest).
  useFocusEffect(useCallback(() => {
    if (pendingCompleteRef.current) {
      pendingCompleteRef.current = false;
      wizardRef.current?.completeWithSuccess();
      setFocusModeOpen(true);
    }
  }, []));

  useEffect(() => {
    if (isDemoMode && assembly_id) {
      db.get<Assembly>('assemblies').find(assembly_id)
        .then(a => db.get<Site>('sites').find(a.siteId))
        .then(site => setBlockedByDemoMode(!isDemoSite(site)))
        .catch(() => setBlockedByDemoMode(true));
    } else {
      setBlockedByDemoMode(false);
    }
  }, [assembly_id, db, isDemoMode]);

  function navigateToFloorPlan(machineId: string, machineName: string) {
    const fps = floorPlans;
    if (fps.length === 0) return;
    const navigate = (fpId: string) => router.replace({
      pathname: '/(app)/floor-plans/[id]',
      params: { id: fpId, entity_id: machineId, entity_type: 'machine', entity_name: machineName },
    });
    if (fps.length === 1) {
      navigate(fps[0].id);
    } else {
      Alert.alert(
        'Choose Floor Plan',
        'Which floor plan should this sub-machine be marked on?',
        [
          ...fps.map(fp => ({ text: fp.name, onPress: () => navigate(fp.id) })),
          { text: 'Cancel', style: 'cancel' as const },
        ],
      );
    }
  }

  async function handleMarkLocation() {
    if (!savedMachineId) return;
    navigateToFloorPlan(savedMachineId, savedName);
  }

  const handleSaveAndMark = singleFlight(async function handleSaveAndMark() {
    if (!nameRef.trim()) { setError('Machine name/reference is required.'); return; }
    if (!(await confirmNotDuplicate(nameRef.trim()))) return;
    setSaving(true);
    try {
      const newMachine = await db.write(async () => {
        return await db.get<Machine>('machines').create(m => {
          m.assemblyId = assembly_id;
          m.machineNameReference = nameRef.trim();
          m.machineCategory = normalizeEntry(machineCategory) || null;
          m.machineUse = normalizeEntry(machineUse) || null;
          m.manufacturer = manufacturer.trim();
          m.model = model.trim();
          m.serialNumber = serialNumber.trim();
          m.description = description.trim();
          m.pictureUrl = pictureUrl;
          m.nameplatePhotoUrl = nameplateUrl;
          m.isSynced = false;
        });
      });
      if (pictureUrl?.startsWith('file://')) {
        await enqueuePhoto({ localUri: pictureUrl, collection: 'machines', recordId: newMachine.id, field: 'picture_url' });
      }
      if (nameplateUrl?.startsWith('file://')) {
        await enqueuePhoto({ localUri: nameplateUrl, collection: 'machines', recordId: newMachine.id, field: 'nameplate_photo_url' });
      }
      // After the photo queue, so the front mirrors exactly what the machine got.
      await saveModelPhotos(
        db, { assemblyId: newMachine.assemblyId, machineId: newMachine.id }, modelShots,
      );
      navigateToFloorPlan(newMachine.id, nameRef.trim());
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  });

  const handleSave = singleFlight(async function handleSave() {
    if (!nameRef.trim()) { setError('Machine name/reference is required.'); return; }
    if (!(await confirmNotDuplicate(nameRef.trim()))) return;
    setSaving(true);
    try {
      // Write locally immediately
      const newMachine = await db.write(async () => {
        return await db.get<Machine>('machines').create(m => {
          m.assemblyId = assembly_id;
          m.machineNameReference = nameRef.trim();
          m.machineCategory = normalizeEntry(machineCategory) || null;
          m.machineUse = normalizeEntry(machineUse) || null;
          m.manufacturer = manufacturer.trim();
          m.model = model.trim();
          m.serialNumber = serialNumber.trim();
          m.description = description.trim();
          m.pictureUrl = pictureUrl;
          m.nameplatePhotoUrl = nameplateUrl;
          m.isSynced = false;
        });
      });

      // Enqueue any locally-stored photos for upload on next sync
      if (pictureUrl?.startsWith('file://')) {
        await enqueuePhoto({ localUri: pictureUrl, collection: 'machines', recordId: newMachine.id, field: 'picture_url' });
      }
      if (nameplateUrl?.startsWith('file://')) {
        await enqueuePhoto({ localUri: nameplateUrl, collection: 'machines', recordId: newMachine.id, field: 'nameplate_photo_url' });
      }
      // After the photo queue, so the front mirrors exactly what the machine got.
      await saveModelPhotos(
        db, { assemblyId: newMachine.assemblyId, machineId: newMachine.id }, modelShots,
      );

      setSavedName(nameRef.trim());
      setSavedMachineId(newMachine.id);
      setSaved(true);
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  });

  function resetForm() {
    setNameRef('');
    setMachineCategory('');
    setMachineUse('');
    setManufacturer('');
    setModel('');
    setSerialNumber('');
    setDescription('');
    setPictureUrl(null);
    setNameplateUrl(null);
    setError(null);
    setSaving(false);
    setSaved(false);
    setSavedName('');
    setSavedMachineId(null);
  }

  if (blockedByDemoMode) return <DemoModeBlocked />;

  if (saved) {
    return (
      <View style={styles.savedContainer}>
        <View style={styles.savedIcon}>
          <Feather name="check-circle" size={58} color={Colors.success} />
        </View>
        <Text style={styles.savedTitle}>Sub-machine Saved</Text>
        <Text style={styles.savedName}>{savedName}</Text>
        <View style={styles.savedActions}>
          <Pressable style={[styles.button, styles.buttonSecondary]} onPress={resetForm}>
            <Feather name="plus" size={19} color="#fff" />
            <Text style={styles.buttonText}>Add Another</Text>
          </Pressable>
          {savedMachineId && hasFloorPlans ? (
            <Pressable
              style={[styles.button, { backgroundColor: Colors.orange }]}
              onPress={handleMarkLocation}
            >
              <Feather name="map-pin" size={19} color="#fff" />
              <Text style={styles.buttonText}>Mark Location</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.button} onPress={() => router.back()}>
            <Feather name="arrow-left" size={19} color="#fff" />
            <Text style={styles.buttonText}>Done</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <>
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable style={styles.focusBanner} onPress={() => setFocusModeOpen(true)}>
        <Feather name="zap" size={15} color={Colors.primary} />
        <Text style={styles.focusBannerText}>Use Focus Mode</Text>
        <Feather name="chevron-right" size={15} color={Colors.primary} />
      </Pressable>

      <Text style={styles.label}>Name / Reference *</Text>
      <TextInput style={styles.input} value={nameRef} onChangeText={setNameRef}
        placeholder="e.g. CNC Lathe 1" placeholderTextColor={Colors.textLight} />

      <MachineCategoryField value={machineCategory} onChange={setMachineCategory}
        labelStyle={styles.label} inputStyle={styles.input} />

      <Text style={styles.label}>Machine Use</Text>
      <TextInput
        style={styles.input}
        value={machineUse}
        onChangeText={setMachineUse}
        placeholder="e.g. Cutting sheet, material feed, pallet handling"
        placeholderTextColor={Colors.textLight}
      />
      {visibleUseSuggestions.length > 0 ? (
        <View style={styles.suggestionWrap}>
          <Text style={styles.suggestionLabel}>Suggested</Text>
          <View style={styles.suggestionRow}>
            {visibleUseSuggestions.map(value => (
              <Pressable key={value} style={styles.suggestionChip} onPress={() => setMachineUse(value)}>
                <Text style={styles.suggestionChipText}>{value}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <Text style={styles.label}>Manufacturer</Text>
      <TextInput style={styles.input} value={manufacturer} onChangeText={setManufacturer}
        placeholder="e.g. Mazak" placeholderTextColor={Colors.textLight} />

      <Text style={styles.label}>Model</Text>
      <TextInput style={styles.input} value={model} onChangeText={setModel}
        placeholder="e.g. QT-200" placeholderTextColor={Colors.textLight} />

      <Text style={styles.label}>Serial Number</Text>
      <TextInput style={styles.input} value={serialNumber} onChangeText={setSerialNumber}
        placeholder="Optional" placeholderTextColor={Colors.textLight} />

      <Text style={styles.label}>Description</Text>
      <TextInput style={[styles.input, styles.multiline]} value={description} onChangeText={setDescription}
        placeholder="Optional description" placeholderTextColor={Colors.textLight} multiline numberOfLines={3} />

      <Text style={styles.label}>Photos</Text>
      <View style={styles.photoRow}>
        <PhotoPicker label="Machine Photo" currentUrl={pictureUrl} onUploaded={setPictureUrl}
          onAnnotationRequest={(uri) => setPendingAnnotation({ source: 'form', uri, field: 'pictureUrl' })} />
        <PhotoPicker label="Nameplate" currentUrl={nameplateUrl} onUploaded={setNameplateUrl}
          onAnnotationRequest={(uri) => setPendingAnnotation({ source: 'form', uri, field: 'nameplateUrl' })} />
      </View>

      {/* The machine photo is the FRONT of the 3D proxy; these are the other
          three sides. Always shown, never gated on the photo above — a strip
          that appears only after one is taken is a strip nobody discovers. */}
      <ModelShots frontUrl={pictureUrl} value={modelShots} onChange={setModelShots} />

      {hasFloorPlans && (
        <>
          <Text style={styles.label}>Location</Text>
          <Pressable style={styles.locationRow} onPress={handleSaveAndMark} disabled={saving}>
            <Feather name="map-pin" size={20} color={Colors.orange} />
            <Text style={styles.locationRowText}>Mark on floor plan</Text>
            <Feather name="chevron-right" size={18} color={Colors.textLight} />
          </Pressable>
        </>
      )}

      <Pressable style={[styles.button, saving && styles.buttonDisabled]} onPress={handleSave} disabled={saving}>
        {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Create Sub-machine</Text>}
      </Pressable>
    </ScrollView>

    <FocusWizardModal
      ref={wizardRef}
      visible={focusModeOpen}
      steps={machineFocusSteps}
      beforeNext={handleWizardBeforeNext}
      onSave={handleFocusSave}
      onClose={() => setFocusModeOpen(false)}
      getSuccessDetail={(d) => {
        // The wizard has no room for the card, so the flag goes in the
        // success line; the machine screen shows the documents.
        const hse = matchCategory(d.machineCategory);
        const flag = hse.status === 'approved' && hse.guidance.length
          ? ` · HSE guidance applies (${hse.guidance.map(g => g.reference || g.title).join(', ')})`
          : '';
        return (d.machineNameReference || '') + flag;
      }}
      onLocationRequest={handleLocationRequest}
      onPhotoRequest={handleWizardPhotoRequest}
    />
    <PhotoAnnotationModal
      visible={!!pendingAnnotation}
      uri={pendingAnnotation?.uri ?? null}
      onDone={handleAnnotationDone}
      onCancel={handleAnnotationCancel}
    />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 19, paddingBottom: 48 },
  focusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.primary + '10',
    borderWidth: 1,
    borderColor: Colors.primary + '30',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 4,
  },
  focusBannerText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: Colors.primary,
  },
  label: { fontSize: 16, fontWeight: '600', color: Colors.text, marginBottom: 7, marginTop: 24 },
  input: {
    backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 10, padding: 14, fontSize: 18, color: Colors.text,
  },
  multiline: { height: 106, textAlignVertical: 'top' },
  photoRow: { flexDirection: 'row', gap: 14 },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
  },
  locationRowText: {
    flex: 1,
    fontSize: 17,
    color: Colors.textMuted,
  },
  suggestionWrap: { marginTop: 10 },
  suggestionLabel: { fontSize: 13, fontWeight: '600', color: Colors.textMuted, marginBottom: 8 },
  suggestionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  suggestionChip: {
    backgroundColor: Colors.primary + '15',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  suggestionChipText: { fontSize: 13, fontWeight: '600', color: Colors.primary },
  button: {
    backgroundColor: Colors.primary, borderRadius: 10, height: 58,
    alignItems: 'center', justifyContent: 'center', marginTop: 38,
    flexDirection: 'row', gap: 10,
  },
  buttonSecondary: { backgroundColor: Colors.orange },
  buttonNeutral: { backgroundColor: Colors.border },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 19 },
  error: { color: Colors.danger, marginBottom: 10, fontSize: 17 },
  savedContainer: {
    flex: 1, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center', padding: 38,
  },
  savedIcon: { marginBottom: 19 },
  savedTitle: { fontSize: 26, fontWeight: '700', color: Colors.text, marginBottom: 7 },
  savedName: { fontSize: 17, color: Colors.textMuted, marginBottom: 38, textAlign: 'center' },
  savedActions: { width: '100%', gap: 14 },
});

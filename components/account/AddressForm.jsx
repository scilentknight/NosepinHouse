"use client";
import { useEffect, useMemo, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { formValidationResolver } from "@/lib/validation/rhfResolver";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { useAddressBookTree } from "@/hooks/useAddressBookTree";
// formId + hideActions let a page submit this form from its own button (e.g. checkout's "Place order").
export function AddressForm({ defaultValues, onSubmit, onCancel, submitLabel = "Save Address", isSaving = false, formError, extraFooter, onLocationChange, formId, hideActions = false, }) {
    const tree = useAddressBookTree();
    const { register, handleSubmit, control, setValue, reset, formState: { errors }, } = useForm({
        resolver: formValidationResolver("address"),
        defaultValues: { addressType: "HOME", ...defaultValues },
    });
    // Cascading selects need their <option>s in the DOM before a native <select>'s
    // value can "stick" — so defaultValues are only applied once the tree has loaded.
    useEffect(() => {
        if (tree && defaultValues) {
            reset({ addressType: "HOME", ...defaultValues });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tree]);
    // useWatch (not watch()) so the React Compiler can optimise this component.
    const [provinceId, districtId, municipalityId, wardNo] = useWatch({
        control,
        name: ["provinceId", "districtId", "municipalityId", "wardNo"],
    });
    useEffect(() => {
        onLocationChange?.({ provinceId, districtId, municipalityId, wardNo });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [provinceId, districtId, municipalityId, wardNo]);
    const prevProvinceId = useRef(provinceId);
    useEffect(() => {
        if (prevProvinceId.current !== provinceId) {
            setValue("districtId", undefined);
            setValue("municipalityId", undefined);
            setValue("wardNo", undefined);
            prevProvinceId.current = provinceId;
        }
    }, [provinceId, setValue]);
    const prevDistrictId = useRef(districtId);
    useEffect(() => {
        if (prevDistrictId.current !== districtId) {
            setValue("municipalityId", undefined);
            setValue("wardNo", undefined);
            prevDistrictId.current = districtId;
        }
    }, [districtId, setValue]);
    const prevMunicipalityId = useRef(municipalityId);
    useEffect(() => {
        if (prevMunicipalityId.current !== municipalityId) {
            setValue("wardNo", undefined);
            prevMunicipalityId.current = municipalityId;
        }
    }, [municipalityId, setValue]);
    const districts = useMemo(() => {
        if (!tree || !provinceId)
            return [];
        const province = tree.provinces.find((p) => p.id === Number(provinceId));
        return province?.districts ?? [];
    }, [tree, provinceId]);
    const municipalities = useMemo(() => {
        if (!districtId)
            return [];
        const district = districts.find((d) => d.id === Number(districtId));
        return district?.municipalities ?? [];
    }, [districts, districtId]);
    const selectedMunicipality = municipalities.find((m) => m.id === Number(municipalityId));
    const wardOptions = selectedMunicipality ? Array.from({ length: selectedMunicipality.wardCount }, (_, i) => i + 1) : [];
    return (<form id={formId} onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Input label="Full Name" error={errors.fullName?.message} {...register("fullName")}/>
      <Input label="Phone" error={errors.phone?.message} {...register("phone")}/>

      <Select label="Province" disabled={!tree} error={errors.provinceId?.message} {...register("provinceId", { valueAsNumber: true })}>
        <option value="">Select province</option>
        {tree?.provinces.map((p) => (<option key={p.id} value={p.id}>
            {p.name}
          </option>))}
      </Select>

      <Select label="District" disabled={!provinceId || districts.length === 0} error={errors.districtId?.message} {...register("districtId", { valueAsNumber: true })}>
        <option value="">Select district</option>
        {districts.map((d) => (<option key={d.id} value={d.id}>
            {d.name}
          </option>))}
      </Select>

      <Select label="City" disabled={!districtId || municipalities.length === 0} error={errors.municipalityId?.message} {...register("municipalityId", { valueAsNumber: true })}>
        <option value="">Select city</option>
        {municipalities.map((m) => (<option key={m.id} value={m.id}>
            {m.name}
          </option>))}
      </Select>

      <Select label="Area" disabled={!selectedMunicipality} error={errors.wardNo?.message} {...register("wardNo", { valueAsNumber: true })}>
        <option value="">Select ward</option>
        {wardOptions.map((w) => (<option key={w} value={w}>
            Ward {w}
          </option>))}
      </Select>

      <Input label="Landmark (Optional)" error={errors.landmark?.message} {...register("landmark")}/>

      <Input label="Local Address / Tole" className="sm:col-span-2" error={errors.line1?.message} {...register("line1")}/>

      <Select label="Address Type" error={errors.addressType?.message} {...register("addressType")}>
        <option value="HOME">Home</option>
        <option value="OFFICE">Office</option>
        <option value="OTHER">Other</option>
      </Select>

      {extraFooter}

      {formError && <p className="text-sm text-red-600 sm:col-span-2">{formError}</p>}

      {!hideActions && (<div className="flex gap-3 sm:col-span-2">
        <Button type="submit" isLoading={isSaving} className="flex-1">
          {submitLabel}
        </Button>
        {onCancel && (<Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>)}
      </div>)}
    </form>);
}

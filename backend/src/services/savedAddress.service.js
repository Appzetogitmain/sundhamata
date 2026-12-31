import { Customer } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

const MAX_ADDRESSES = 10;

export const serializeAddress = (a) => ({
  id: a._id.toString(),
  label: a.label ?? 'Home',
  name: a.name,
  mobile: a.mobile,
  addressLine: a.addressLine,
  city: a.city,
  state: a.state ?? null,
  pincode: a.pincode,
  isDefault: Boolean(a.isDefault),
  createdAt: a.createdAt,
  updatedAt: a.updatedAt,
});

const syncLegacyFieldsFromDefault = (customer) => {
  const def = customer.savedAddresses.find((a) => a.isDefault) ?? customer.savedAddresses[0];
  if (def) {
    customer.address = def.addressLine;
    customer.city = def.city;
    customer.pincode = def.pincode;
  }
};

/** Ensures legacy profile address (address + city + pincode) appears in savedAddresses on first read. */
const hydrateCustomerAddresses = async (customerId) => {
  const customer = await Customer.findById(customerId);
  if (!customer) throw ApiError.notFound('Customer not found');
  if (
    (!customer.savedAddresses || customer.savedAddresses.length === 0) &&
    customer.address &&
    customer.city &&
    customer.pincode &&
    /^\d{6}$/.test(customer.pincode)
  ) {
    customer.savedAddresses = [
      {
        label: 'Home',
        name: customer.name || 'Customer',
        mobile: (customer.mobile || '').replace(/^\+91/, ''),
        addressLine: customer.address,
        city: customer.city,
        state: null,
        pincode: customer.pincode,
        isDefault: true,
      },
    ];
    await customer.save();
  }
  return customer;
};

export const listSavedAddresses = async (customerId) => {
  const customer = await hydrateCustomerAddresses(customerId);
  const sorted = [...(customer.savedAddresses ?? [])].sort(
    (a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault))
  );
  return { items: sorted.map(serializeAddress) };
};

export const addSavedAddress = async (customerId, input) => {
  const customer = await hydrateCustomerAddresses(customerId);
  if (customer.savedAddresses.length >= MAX_ADDRESSES) {
    throw ApiError.unprocessable(`You can save up to ${MAX_ADDRESSES} delivery addresses`);
  }
  const makeDefault = input.isDefault === true || customer.savedAddresses.length === 0;
  if (makeDefault) {
    for (const addr of customer.savedAddresses) addr.isDefault = false;
  }
  customer.savedAddresses.push({
    label: input.label ?? 'Home',
    name: input.name.trim(),
    mobile: input.mobile.trim(),
    addressLine: input.addressLine.trim(),
    city: input.city.trim(),
    state: input.state?.trim() || null,
    pincode: input.pincode.trim(),
    isDefault: makeDefault,
  });
  syncLegacyFieldsFromDefault(customer);
  await customer.save();
  return listSavedAddresses(customerId);
};

export const updateSavedAddress = async (customerId, addressId, patch) => {
  const customer = await hydrateCustomerAddresses(customerId);
  const target = customer.savedAddresses.id(addressId);
  if (!target) throw ApiError.notFound('Address not found');

  for (const field of ['label', 'name', 'mobile', 'addressLine', 'city', 'state', 'pincode']) {
    if (patch[field] !== undefined) target[field] = typeof patch[field] === 'string' ? patch[field].trim() || null : patch[field];
  }
  if (patch.isDefault === true) {
    for (const addr of customer.savedAddresses) {
      addr.isDefault = addr._id.toString() === addressId;
    }
  }
  syncLegacyFieldsFromDefault(customer);
  await customer.save();
  return listSavedAddresses(customerId);
};

export const deleteSavedAddress = async (customerId, addressId) => {
  const customer = await hydrateCustomerAddresses(customerId);
  const target = customer.savedAddresses.id(addressId);
  if (!target) throw ApiError.notFound('Address not found');
  const wasDefault = Boolean(target.isDefault);
  target.deleteOne();
  if (wasDefault && customer.savedAddresses.length > 0) {
    customer.savedAddresses[0].isDefault = true;
  }
  syncLegacyFieldsFromDefault(customer);
  await customer.save();
  return listSavedAddresses(customerId);
};

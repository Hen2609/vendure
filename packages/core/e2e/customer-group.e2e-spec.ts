import {
    CurrencyCode,
    DeletionResult,
    HistoryEntryType,
    LanguageCode,
} from '@vendure/common/lib/generated-types';
import { pick } from '@vendure/common/lib/pick';
import { mergeConfig } from '@vendure/core';
import { createTestEnvironment, E2E_DEFAULT_CHANNEL_TOKEN } from '@vendure/testing';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { initialData } from '../../../e2e-common/e2e-initial-data';
import { TEST_SETUP_TIMEOUT_MS, testConfig } from '../../../e2e-common/test-config';

import { ResultOf } from './graphql/graphql-admin';
import {
    addCustomersToGroupDocument,
    createChannelDocument,
    createCustomerDocument,
    createCustomerGroupDocument,
    createPromotionDocument,
    deleteCustomerDocument,
    deleteCustomerGroupDocument,
    getCustomerGroupDocument,
    getCustomerGroupsDocument,
    getCustomerHistoryDocument,
    getCustomerListDocument,
    getCustomerWithGroupsDocument,
    removeCustomersFromGroupDocument,
    updateCustomerGroupDocument,
} from './graphql/shared-definitions';
import { assertThrowsWithMessage } from './utils/assert-throws-with-message';
import { sortById } from './utils/test-order-utils';

describe('CustomerGroup resolver', () => {
    const { server, adminClient } = createTestEnvironment(testConfig());

    let customers: ResultOf<typeof getCustomerListDocument>['customers']['items'];

    beforeAll(async () => {
        await server.init({
            initialData,
            productsCsvPath: path.join(__dirname, 'fixtures/e2e-products-minimal.csv'),
            customerCount: 5,
        });
        await adminClient.asSuperAdmin();
        const result = await adminClient.query(getCustomerListDocument);
        customers = result.customers.items;
    }, TEST_SETUP_TIMEOUT_MS);

    afterAll(async () => {
        await server.destroy();
    });

    it('create', async () => {
        const { createCustomerGroup } = await adminClient.query(createCustomerGroupDocument, {
            input: {
                name: 'group 1',
                customerIds: [customers[0].id, customers[1].id],
            },
        });

        expect(createCustomerGroup.name).toBe('group 1');
        expect(createCustomerGroup.customers.items.sort(sortById)).toEqual([
            { id: customers[0].id },
            { id: customers[1].id },
        ]);
    });

    it('history entry for CUSTOMER_ADDED_TO_GROUP after group created', async () => {
        const { customer } = await adminClient.query(getCustomerHistoryDocument, {
            id: customers[0].id,
            options: {
                skip: 3,
            },
        });

        expect(customer?.history.items.map(pick(['type', 'data']))).toEqual([
            {
                type: HistoryEntryType.CUSTOMER_ADDED_TO_GROUP,
                data: {
                    groupName: 'group 1',
                },
            },
        ]);
    });

    it('customerGroups', async () => {
        const { customerGroups } = await adminClient.query(getCustomerGroupsDocument, {
            options: {},
        });

        expect(customerGroups.totalItems).toBe(1);
        expect(customerGroups.items[0].name).toBe('group 1');
    });

    it('customerGroup with customer list options', async () => {
        const { customerGroup } = await adminClient.query(getCustomerGroupDocument, {
            id: 'T_1',
            options: {
                take: 1,
            },
        });

        expect(customerGroup?.id).toBe('T_1');
        expect(customerGroup?.name).toBe('group 1');
        expect(customerGroup?.customers.items.length).toBe(1);
        expect(customerGroup?.customers.totalItems).toBe(2);
    });

    it('update', async () => {
        const { updateCustomerGroup } = await adminClient.query(updateCustomerGroupDocument, {
            input: {
                id: 'T_1',
                name: 'group 1 updated',
            },
        });

        expect(updateCustomerGroup.name).toBe('group 1 updated');
    });

    it('addCustomersToGroup with existing customer', async () => {
        const { addCustomersToGroup } = await adminClient.query(addCustomersToGroupDocument, {
            groupId: 'T_1',
            customerIds: [customers[0].id],
        });
        expect(addCustomersToGroup.customers.items.sort(sortById)).toEqual([
            { id: customers[0].id },
            { id: customers[1].id },
        ]);
    });

    it('addCustomersToGroup with new customers', async () => {
        const { addCustomersToGroup } = await adminClient.query(addCustomersToGroupDocument, {
            groupId: 'T_1',
            customerIds: [customers[2].id, customers[3].id],
        });

        expect(addCustomersToGroup.customers.items.sort(sortById)).toEqual([
            { id: customers[0].id },
            { id: customers[1].id },
            { id: customers[2].id },
            { id: customers[3].id },
        ]);
    });

    it('history entry for CUSTOMER_ADDED_TO_GROUP not duplicated', async () => {
        const { customer } = await adminClient.query(getCustomerHistoryDocument, {
            id: customers[0].id,
            options: {
                filter: {
                    type: { eq: HistoryEntryType.CUSTOMER_ADDED_TO_GROUP },
                },
            },
        });

        expect(customer?.history.items.map(pick(['type', 'data']))).toEqual([
            {
                type: HistoryEntryType.CUSTOMER_ADDED_TO_GROUP,
                data: {
                    groupName: 'group 1',
                },
            },
        ]);
    });

    it('history entry for CUSTOMER_ADDED_TO_GROUP after customer added', async () => {
        const { customer } = await adminClient.query(getCustomerHistoryDocument, {
            id: customers[2].id,
            options: {
                skip: 3,
            },
        });

        expect(customer?.history.items.map(pick(['type', 'data']))).toEqual([
            {
                type: HistoryEntryType.CUSTOMER_ADDED_TO_GROUP,
                data: {
                    groupName: 'group 1 updated',
                },
            },
        ]);
    });

    it('customer.groups field resolver', async () => {
        const { customer } = await adminClient.query(getCustomerWithGroupsDocument, {
            id: customers[0].id,
        });

        expect(customer?.groups).toEqual([{ id: 'T_1', name: 'group 1 updated' }]);
    });

    it(
        'removeCustomersFromGroup with invalid customerId',
        assertThrowsWithMessage(async () => {
            await adminClient.query(removeCustomersFromGroupDocument, {
                groupId: 'T_1',
                customerIds: [customers[4].id],
            });
        }, 'Customer does not belong to this CustomerGroup'),
    );

    it('removeCustomersFromGroup with valid customerIds', async () => {
        const { removeCustomersFromGroup } = await adminClient.query(removeCustomersFromGroupDocument, {
            groupId: 'T_1',
            customerIds: [customers[1].id, customers[3].id],
        });

        expect(removeCustomersFromGroup.customers.items.sort(sortById)).toEqual([
            { id: customers[0].id },
            { id: customers[2].id },
        ]);
    });

    it('history entry for CUSTOMER_REMOVED_FROM_GROUP', async () => {
        const { customer } = await adminClient.query(getCustomerHistoryDocument, {
            id: customers[1].id,
            options: {
                skip: 4,
            },
        });

        expect(customer?.history.items.map(pick(['type', 'data']))).toEqual([
            {
                type: HistoryEntryType.CUSTOMER_REMOVED_FROM_GROUP,
                data: {
                    groupName: 'group 1 updated',
                },
            },
        ]);
    });

    it('deleteCustomerGroup', async () => {
        const { deleteCustomerGroup } = await adminClient.query(deleteCustomerGroupDocument, {
            id: 'T_1',
        });

        expect(deleteCustomerGroup.message).toBeNull();
        expect(deleteCustomerGroup.result).toBe(DeletionResult.DELETED);

        const { customerGroups } = await adminClient.query(getCustomerGroupsDocument);
        expect(customerGroups.totalItems).toBe(0);
    });

    // https://github.com/vendurehq/vendure/issues/1785
    it('removes customer from group when customer is deleted', async () => {
        const customer5Id = customers[4].id;
        const { createCustomerGroup } = await adminClient.query(createCustomerGroupDocument, {
            input: {
                name: 'group-1785',
                customerIds: [customer5Id],
            },
        });

        expect(createCustomerGroup.customers.items).toEqual([{ id: customer5Id }]);

        await adminClient.query(deleteCustomerDocument, {
            id: customer5Id,
        });

        const { customerGroup } = await adminClient.query(getCustomerGroupDocument, {
            id: createCustomerGroup.id,
        });

        expect(customerGroup?.customers.items).toEqual([]);
    });
});

describe('Channel-scoped customer groups', () => {
    const channelToken = 'customer-groups-second-channel';
    const { server, adminClient } = createTestEnvironment(
        mergeConfig(testConfig(), { customerOptions: { customerGroupScope: 'channel' } }),
    );

    beforeAll(async () => {
        await server.init({ initialData, customerCount: 1 });
        await adminClient.asSuperAdmin();
        await adminClient.query(createChannelDocument, {
            input: {
                code: channelToken,
                token: channelToken,
                defaultLanguageCode: LanguageCode.en,
                currencyCode: CurrencyCode.GBP,
                pricesIncludeTax: true,
                defaultShippingZoneId: 'T_1',
                defaultTaxZoneId: 'T_1',
            },
        });
    }, TEST_SETUP_TIMEOUT_MS);

    afterAll(async () => {
        await server.destroy();
    });

    it('isolates group records and group history for a customer shared by two channels', async () => {
        const { customers } = await adminClient.query(getCustomerListDocument);
        const customer = customers.items[0];
        const { createCustomerGroup: firstGroup } = await adminClient.query(createCustomerGroupDocument, {
            input: { name: 'VIP', customerIds: [customer.id] },
        });

        adminClient.setChannelToken(channelToken);
        await adminClient.query(createCustomerDocument, {
            input: {
                firstName: customer.firstName,
                lastName: customer.lastName,
                emailAddress: customer.emailAddress,
            },
        });
        const { createCustomerGroup: secondGroup } = await adminClient.query(createCustomerGroupDocument, {
            input: { name: 'VIP' },
        });
        expect(secondGroup.id).not.toBe(firstGroup.id);

        const { customerGroups } = await adminClient.query(getCustomerGroupsDocument, { options: {} });
        expect(customerGroups.items.map(group => group.id)).toEqual([secondGroup.id]);
        const { customerGroup } = await adminClient.query(getCustomerGroupDocument, {
            id: firstGroup.id,
            options: {},
        });
        expect(customerGroup).toBeNull();
        const { customer: fromSecondChannel } = await adminClient.query(getCustomerWithGroupsDocument, {
            id: customer.id,
        });
        expect(fromSecondChannel?.groups).toEqual([]);
        const { customer: secondChannelHistory } = await adminClient.query(getCustomerHistoryDocument, {
            id: customer.id,
        });
        expect(secondChannelHistory?.history.items.map(entry => entry.type)).not.toContain(
            HistoryEntryType.CUSTOMER_ADDED_TO_GROUP,
        );
        await expect(
            adminClient.query(updateCustomerGroupDocument, {
                input: { id: firstGroup.id, name: 'Other tenant' },
            }),
        ).rejects.toThrow();
        await expect(adminClient.query(deleteCustomerGroupDocument, { id: firstGroup.id })).rejects.toThrow();
        await expect(
            adminClient.query(addCustomersToGroupDocument, {
                groupId: firstGroup.id,
                customerIds: [customer.id],
            }),
        ).rejects.toThrow();

        const promotionInput = {
            enabled: true,
            translations: [{ languageCode: LanguageCode.en, name: 'VIP discount', description: '' }],
            conditions: [
                {
                    code: 'customer_group',
                    arguments: [{ name: 'customerGroupId', value: firstGroup.id }],
                },
            ],
            actions: [
                {
                    code: 'order_percentage_discount',
                    arguments: [{ name: 'discount', value: '10' }],
                },
            ],
        };
        await expect(adminClient.query(createPromotionDocument, { input: promotionInput })).rejects.toThrow();

        adminClient.setChannelToken(E2E_DEFAULT_CHANNEL_TOKEN);
        const { customer: fromFirstChannel } = await adminClient.query(getCustomerWithGroupsDocument, {
            id: customer.id,
        });
        expect(fromFirstChannel?.groups.map(group => group.id)).toEqual([firstGroup.id]);
        const { createPromotion } = await adminClient.query(createPromotionDocument, {
            input: promotionInput,
        });
        expect(createPromotion).toMatchObject({ name: 'VIP discount' });
    });
});

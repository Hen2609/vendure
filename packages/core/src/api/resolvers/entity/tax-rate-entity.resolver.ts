import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Permission } from '@vendure/common/lib/generated-types';

import { idsAreEqual } from '../../../common/utils';
import { ConfigService } from '../../../config/config.service';
import { CustomerGroup } from '../../../entity/customer-group/customer-group.entity';
import { TaxRate } from '../../../entity/tax-rate/tax-rate.entity';
import { TaxRateService } from '../../../service/services/tax-rate.service';
import { RequestContext } from '../../common/request-context';
import { Allow } from '../../decorators/allow.decorator';
import { Ctx } from '../../decorators/request-context.decorator';

@Resolver('TaxRate')
export class TaxRateEntityResolver {
    constructor(
        private taxRateService: TaxRateService,
        private configService: ConfigService,
    ) {}

    @Allow(Permission.ReadCustomer, Permission.ReadCustomerGroup)
    @ResolveField()
    async customerGroup(
        @Ctx() ctx: RequestContext,
        @Parent() taxRate: TaxRate,
    ): Promise<CustomerGroup | undefined> {
        const group =
            taxRate.customerGroup ?? (await this.taxRateService.findOne(ctx, taxRate.id))?.customerGroup;
        if (
            this.configService.customerOptions.customerGroupScope === 'channel' &&
            !idsAreEqual(group?.ownerChannelId, ctx.channelId)
        ) {
            return undefined;
        }
        return group;
    }
}

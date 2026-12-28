-- Откат 20270128090100_gimmi_subscription_limit: предел и проверка раздела снимаются, подписки не меняются.

drop trigger if exists b_subscription_guard on public.seller_subscriptions;
drop function if exists gimmi_market.subscription_guard();

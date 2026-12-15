import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestBudgetNotificationPermission(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

export async function sendBudgetLimitNotification(params: {
  budgetName: string;
  percentage: number;
}): Promise<void> {
  const granted = await requestBudgetNotificationPermission();
  if (!granted) return;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: params.percentage >= 100 ? 'PennyWise: Budget Exceeded' : 'PennyWise: Budget Warning',
      body: `${params.budgetName} has reached ${params.percentage.toFixed(0)}% of your limit.`,
    },
    trigger: null,
  });
}

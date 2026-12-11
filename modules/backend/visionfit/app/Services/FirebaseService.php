<?php
namespace App\Services;

use Kreait\Firebase\Contract\Messaging;
use Kreait\Firebase\Messaging\CloudMessage;
use Kreait\Firebase\Messaging\Notification;

class FirebaseService
{
    protected $messaging;

    public function __construct(Messaging $messaging)
    {
        $this->messaging = $messaging;
    }

    // Gửi thông báo đến một thiết bị
    public function sendToDevice($fcmToken, $title, $body, $data = [])
    {
        $message = CloudMessage::withTarget('token', $fcmToken)
            ->withNotification(
                Notification::create($title, $body)
            )
            ->withData($data);

        return $this->messaging->send($message);
    }
}